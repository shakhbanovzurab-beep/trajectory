"""CatBoost training pipeline for the ML ranker.

Called by the weekly ARQ cron. Not imported on hot path.
"""

from __future__ import annotations

import logging
import random
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.ml import model_registry
from app.ml.feature_builder import ALL_FEATURES, CAT_FEATURES, build_row
from app.ml.labels import load_labels
from app.models.vacancy import Vacancy
from app.models.construction_student_profile import ConstructionStudentProfile

logger = logging.getLogger(__name__)

_RANKER_NAME = "ranker_v1"
_MIN_TRAIN_PAIRS = 2000
_NDCG_THRESHOLD = 0.03  # model must beat heuristic by ≥3pp


async def run_training(
    db: AsyncSession,
    run_id: int,
    window_days: int = 90,
) -> dict[str, Any]:
    """Full training cycle. Returns metrics dict."""
    labels = await load_labels(db, window_days)
    logger.info("Training: loaded %d labelled pairs", len(labels))

    if len(labels) < _MIN_TRAIN_PAIRS:
        return {
            "status": "skipped",
            "reason": f"only {len(labels)} pairs < {_MIN_TRAIN_PAIRS}",
        }

    pairs = await _enrich_pairs(db, labels)
    if not pairs:
        return {"status": "skipped", "reason": "enrichment produced 0 pairs"}

    train, val, test = _split(pairs)
    logger.info("Split: train=%d val=%d test=%d", len(train), len(val), len(test))

    model, metrics = _train(train, val)
    heuristic_ndcg = _heuristic_ndcg(test)
    metrics["heuristic_ndcg"] = heuristic_ndcg
    metrics["n_train"] = len(train)

    should_activate = (
        metrics.get("ndcg_at_10", 0.0) > heuristic_ndcg + _NDCG_THRESHOLD
        and len(train) >= _MIN_TRAIN_PAIRS
    )

    if should_activate:
        version = await _save_and_activate(db, model, metrics, run_id)
        metrics["activated"] = True
        metrics["version"] = version
        logger.info("Model activated: NDCG=%.4f > heuristic=%.4f + %.2f", metrics["ndcg_at_10"], heuristic_ndcg, _NDCG_THRESHOLD)
    else:
        metrics["activated"] = False
        logger.info("Model NOT activated: NDCG=%.4f, heuristic=%.4f", metrics.get("ndcg_at_10", 0.0), heuristic_ndcg)

    return metrics


async def _enrich_pairs(
    db: AsyncSession, labels: list[dict],
) -> list[dict]:
    """Join labels with vacancy and user profile data."""
    vacancy_ids = list({p["vacancy_id"] for p in labels})
    user_ids = list({p["user_id"] for p in labels})

    vacancies = await _load_vacancies(db, vacancy_ids)
    profiles = await _load_profiles(db, user_ids)

    result = []
    for p in labels:
        vac = vacancies.get(p["vacancy_id"])
        profile = profiles.get(p["user_id"], {})
        if vac is None:
            continue
        row = build_row(
            cosine_dist=0.3,  # dummy for training (real dist not stored)
            vacancy=_vacancy_dict(vac),
            user_profile=profile,
        )
        row["label"] = p["label"]
        row["group_id"] = p["user_id"]
        result.append(row)
    return result


async def _load_vacancies(db: AsyncSession, ids: list[str]) -> dict[str, Vacancy]:
    if not ids:
        return {}
    rows = (await db.execute(select(Vacancy).where(Vacancy.id.in_(ids)))).scalars()
    return {v.id: v for v in rows}


async def _load_profiles(db: AsyncSession, user_ids: list[str]) -> dict[str, dict]:
    if not user_ids:
        return {}
    rows = (await db.execute(
        select(ConstructionStudentProfile).where(
            ConstructionStudentProfile.user_id.in_(user_ids)
        )
    )).scalars()
    return {
        p.user_id: {
            "tool_levels": p.tool_levels or {},
            "normative_docs": p.normative_docs or [],
            "documentation_sections": p.documentation_sections or [],
            "course": None,
        }
        for p in rows
    }


def _vacancy_dict(v: Vacancy) -> dict:
    days_ago = None
    if v.published_at:
        now = datetime.now(timezone.utc)
        pub = v.published_at.replace(tzinfo=timezone.utc) if not v.published_at.tzinfo else v.published_at
        days_ago = max((now - pub).days, 0)
    return {
        "direction": v.direction,
        "position_type": getattr(v, "position_type", None),
        "required_tools": getattr(v, "required_tools", None) or [],
        "required_normatives": getattr(v, "required_normatives", None) or [],
        "documentation_section": getattr(v, "documentation_section", None) or [],
        "work_format": getattr(v, "work_format", None) or [],
        "salary_from": v.salary_from,
        "salary_to": v.salary_to,
        "published_days_ago": days_ago,
    }


def _split(pairs: list[dict]) -> tuple[list[dict], list[dict], list[dict]]:
    """User-stratified 80/10/10 split."""
    by_user: dict[str, list[dict]] = defaultdict(list)
    for p in pairs:
        by_user[p["group_id"]].append(p)

    users = list(by_user.keys())
    random.shuffle(users)
    n = len(users)
    train_end = int(n * 0.8)
    val_end = int(n * 0.9)

    train = [p for u in users[:train_end] for p in by_user[u]]
    val = [p for u in users[train_end:val_end] for p in by_user[u]]
    test = [p for u in users[val_end:] for p in by_user[u]]
    return train, val, test


def _train(
    train: list[dict], val: list[dict],
) -> tuple[Any, dict]:
    """Train CatBoost and return (model, metrics)."""
    try:
        import pandas as pd  # type: ignore[import]
        from catboost import CatBoostRanker, Pool  # type: ignore[import]
    except ImportError as e:
        logger.error("catboost/pandas not installed: %s", e)
        return None, {"error": str(e)}

    cat_idx = [ALL_FEATURES.index(f) for f in CAT_FEATURES]

    def make_pool(data: list[dict]) -> Pool:
        df = pd.DataFrame(data, columns=ALL_FEATURES + ["label", "group_id"])
        return Pool(
            data=df[ALL_FEATURES],
            label=df["label"],
            group_id=df["group_id"],
            cat_features=cat_idx,
        )

    train_pool = make_pool(train)
    val_pool = make_pool(val)

    model = CatBoostRanker(
        iterations=500,
        learning_rate=0.05,
        depth=6,
        loss_function="QueryRMSE",
        eval_metric="NDCG:top=10",
        random_seed=42,
        verbose=50,
        early_stopping_rounds=30,
    )
    model.fit(train_pool, eval_set=val_pool)

    best_iter = model.get_best_iteration() or 0
    best_ndcg = model.get_best_score().get("validation", {}).get("NDCG:top=10", 0.0)
    return model, {"ndcg_at_10": best_ndcg, "best_iter": best_iter}


def _heuristic_ndcg(test: list[dict]) -> float:
    """Approximate heuristic NDCG using cosine_sim as proxy score."""
    by_group: dict[str, list[dict]] = defaultdict(list)
    for p in test:
        by_group[p["group_id"]].append(p)

    ndcgs = []
    for group in by_group.values():
        if len(group) < 2:
            continue
        sorted_by_score = sorted(group, key=lambda x: x["cosine_sim"], reverse=True)
        ndcgs.append(_dcg_at_k(sorted_by_score, k=10))

    return sum(ndcgs) / len(ndcgs) if ndcgs else 0.0


def _dcg_at_k(ranked: list[dict], k: int = 10) -> float:
    import math
    dcg = 0.0
    for i, item in enumerate(ranked[:k]):
        dcg += (2 ** item["label"] - 1) / math.log2(i + 2)
    return dcg


async def _save_and_activate(
    db: AsyncSession, model: Any, metrics: dict, run_id: int,
) -> int:
    from app.models.ml_model import MLModel

    # Get next version
    existing = (await db.execute(
        select(MLModel.version).where(MLModel.name == _RANKER_NAME).order_by(MLModel.version.desc()).limit(1)
    )).scalar_one_or_none()
    version = (existing or 0) + 1

    path = model_registry.save_model(model, _RANKER_NAME, version)

    # Deactivate previous
    await db.execute(
        update(MLModel).where(MLModel.name == _RANKER_NAME).values(is_active=False)
    )

    new_model = MLModel(
        name=_RANKER_NAME,
        version=version,
        algorithm="catboost",
        feature_schema_version=1,
        metrics=metrics,
        path=str(path),
        is_active=True,
    )
    db.add(new_model)
    await db.flush()

    # Hot-reload
    model_registry.load_active(_RANKER_NAME, version, str(path))
    return version
