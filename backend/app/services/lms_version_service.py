"""LMS step versioning with deterministic A/B routing.

Each step can have multiple `LMSStepVersion` rows (label + content + weight).
Students are routed once (stored in `LMSStepExposure`) and pinned thereafter.
Routing is a weighted sha256(user_id:step_id)%total so it's deterministic
without server-side RNG state.

Metrics aggregate over `lms_step_exposures` × `lms_progress` for
completion rate and avg score per variant.
"""

from __future__ import annotations

import hashlib
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.lms import (
    LMSEnrollment, LMSProgress, LMSStep, LMSStepExposure, LMSStepVersion,
)


def _hash_int(key: str) -> int:
    return int(hashlib.sha256(key.encode()).hexdigest(), 16)


def _pick_weighted(
    versions: list[LMSStepVersion], user_id: str, step_id: int,
) -> LMSStepVersion:
    active = [v for v in versions if v.is_active]
    if not active:
        raise HTTPException(404, "Активных версий шага нет")
    total = sum(max(0, v.weight) for v in active)
    if total <= 0:
        return active[0]
    point = _hash_int(f"{step_id}:{user_id}") % total
    running = 0
    for v in active:
        running += max(0, v.weight)
        if point < running:
            return v
    return active[-1]


async def _fetch_versions(db: AsyncSession, step_id: int) -> list[LMSStepVersion]:
    q = (
        select(LMSStepVersion)
        .where(LMSStepVersion.step_id == step_id)
        .order_by(LMSStepVersion.created_at.asc())
    )
    return list((await db.execute(q)).scalars().all())


async def _existing_exposure(
    db: AsyncSession, step_id: int, user_id: str,
) -> LMSStepExposure | None:
    q = select(LMSStepExposure).where(
        LMSStepExposure.step_id == step_id, LMSStepExposure.user_id == user_id,
    )
    return (await db.execute(q)).scalar_one_or_none()


async def assign_version(
    db: AsyncSession, step_id: int, user_id: str,
) -> dict[str, Any] | None:
    """Pick-or-fetch a variant. Returns None if step has no versions (fall back
    to the step's base `content`)."""
    versions = await _fetch_versions(db, step_id)
    if not versions:
        return None
    exposure = await _existing_exposure(db, step_id, user_id)
    if exposure is not None:
        version = await db.get(LMSStepVersion, exposure.version_id)
        if version is not None and version.is_active:
            return {
                "version_id": version.id, "label": version.label,
                "content": version.content,
            }
    version = _pick_weighted(versions, user_id, step_id)
    db.add(LMSStepExposure(
        step_id=step_id, user_id=user_id, version_id=version.id,
    ))
    await db.commit()
    return {
        "version_id": version.id, "label": version.label,
        "content": version.content,
    }


async def list_versions(
    db: AsyncSession, step_id: int,
) -> list[dict[str, Any]]:
    versions = await _fetch_versions(db, step_id)
    return [
        {
            "id": v.id, "step_id": v.step_id, "label": v.label,
            "content": v.content, "weight": v.weight,
            "is_control": v.is_control, "is_active": v.is_active,
            "created_at": v.created_at,
        }
        for v in versions
    ]


async def create_version(
    db: AsyncSession, step_id: int, user_id: str, payload: dict[str, Any],
) -> dict[str, Any]:
    step = await db.get(LMSStep, step_id)
    if step is None:
        raise HTTPException(404, "Шаг не найден")
    version = LMSStepVersion(
        step_id=step_id, label=payload["label"], content=payload["content"],
        weight=int(payload.get("weight", 100)),
        is_control=bool(payload.get("is_control", False)),
        created_by=user_id,
    )
    db.add(version)
    await db.commit()
    await db.refresh(version)
    return {
        "id": version.id, "step_id": version.step_id, "label": version.label,
        "content": version.content, "weight": version.weight,
        "is_control": version.is_control, "is_active": version.is_active,
        "created_at": version.created_at,
    }


async def archive_version(db: AsyncSession, version_id: int) -> None:
    version = await db.get(LMSStepVersion, version_id)
    if version is None:
        raise HTTPException(404, "Версия не найдена")
    version.is_active = False
    await db.commit()


async def update_weight(
    db: AsyncSession, version_id: int, weight: int,
) -> None:
    version = await db.get(LMSStepVersion, version_id)
    if version is None:
        raise HTTPException(404, "Версия не найдена")
    version.weight = max(0, min(1000, weight))
    await db.commit()


async def version_metrics(
    db: AsyncSession, step_id: int,
) -> list[dict[str, Any]]:
    versions = await _fetch_versions(db, step_id)
    metrics: list[dict[str, Any]] = []
    for v in versions:
        metrics.append(await _version_point(db, v))
    return metrics


async def _version_point(
    db: AsyncSession, version: LMSStepVersion,
) -> dict[str, Any]:
    q_users = select(func.count(LMSStepExposure.id)).where(
        LMSStepExposure.version_id == version.id,
    )
    users_exposed = int((await db.execute(q_users)).scalar_one() or 0)
    q_done = (
        select(func.count(LMSProgress.id), func.avg(LMSProgress.score))
        .join(LMSEnrollment, LMSEnrollment.id == LMSProgress.enrollment_id)
        .join(
            LMSStepExposure,
            (LMSStepExposure.step_id == LMSProgress.step_id)
            & (LMSStepExposure.user_id == LMSEnrollment.user_id),
        )
        .where(
            LMSStepExposure.version_id == version.id,
            LMSProgress.state == "completed",
        )
    )
    row = (await db.execute(q_done)).one()
    users_completed = int(row[0] or 0)
    avg_score = float(row[1]) if row[1] is not None else None
    rate = users_completed / users_exposed if users_exposed else 0.0
    return {
        "version_id": version.id, "label": version.label, "weight": version.weight,
        "users_exposed": users_exposed, "users_completed": users_completed,
        "avg_score": avg_score, "completion_rate": round(rate, 4),
    }
