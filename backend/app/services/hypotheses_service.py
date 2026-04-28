"""Growth hypotheses service.

Manages CRUD for GrowthHypothesis records and integrates with
DeepSeek to auto-generate hypotheses from live metrics and to
produce AI comments on manually created hypotheses.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.growth_hypothesis import GrowthHypothesis
from app.schemas.metrics import HypothesisCreate, HypothesisUpdate

logger = logging.getLogger(__name__)

_PREDEFINED_CATEGORIES = frozenset({
    "Привлечение", "Активация", "Удержание",
    "Монетизация", "Реферальная программа", "Прочее",
})

_STATUSES = frozenset({
    "Новая", "В работе", "Проверена", "Отклонена",
})

_GENERATE_PROMPT_TMPL = """Ты автономный агент роста SaaS-платформы Trajectory — маркетплейса Data Science вакансий.
B2C подписка: {b2c_price} ₽/мес, B2B подписка: {b2b_price} ₽/мес.

Текущие метрики платформы:
```json
{snapshot}
```

Действуй самостоятельно как опытный growth-аналитик. Проанализируй метрики выше и сгенерируй 12 гипотез роста.
Ты свободен выбирать ЛЮБУЮ тему и направление: продуктовые улучшения, маркетинг, монетизация, UX, \
retention, виральность, партнёрства, контент, геймификация, AI-функции, ценообразование, onboarding, \
B2B-продажи, community, интеграции — что угодно, что способно дать рост на основе реальных данных.
Для поля category придумай подходящее короткое название (до 30 символов) — не ограничивай себя \
стандартными категориями, если видишь более точную формулировку.

Верни строго JSON-массив без лишнего текста:
[
  {{
    "title": "Короткий заголовок (до 80 символов)",
    "description": "Что именно сделать и почему (2-3 конкретных предложения)",
    "category": "Любая подходящая категория (до 30 символов)",
    "impact": <1-10>,
    "confidence": <1-10>,
    "ease": <1-10>,
    "expected_result": "Конкретный измеримый результат с цифрами и сроком",
    "ai_comment": "Обоснование со ссылками на реальные метрики выше (2-3 предложения)"
  }}
]"""

_COMMENT_PROMPT_TMPL = """Ты аналитик роста SaaS-платформы Trajectory.
B2C подписка: {b2c_price} ₽/мес, B2B подписка: {b2b_price} ₽/мес.

Текущие метрики:
```json
{snapshot}
```

Гипотеза:
Название: {title}
Описание: {description}
Ожидаемый результат: {expected_result}

Напиши короткий аналитический комментарий (2-4 предложения) к этой гипотезе,
основываясь на реальных метриках выше. Укажи, насколько она актуальна сейчас
и на какие конкретные показатели повлияет. Только текст комментария, без заголовков."""


# ---------------------------------------------------------------------------
# DeepSeek helpers
# ---------------------------------------------------------------------------

async def _call_deepseek(prompt: str, max_tokens: int = 2000) -> str:
    """Call DeepSeek chat and return raw content string."""
    from openai import AsyncOpenAI
    client = AsyncOpenAI(
        api_key=settings.deepseek_api_key,
        base_url=settings.deepseek_base_url,
    )
    resp = await client.chat.completions.create(
        model="deepseek-chat",
        messages=[{"role": "user", "content": prompt}],
        max_tokens=max_tokens,
        temperature=0.7,
    )
    return resp.choices[0].message.content or ""


def _parse_json_array(raw: str) -> list[dict]:
    """Extract the first JSON array from raw string."""
    match = re.search(r"\[.*\]", raw, re.DOTALL)
    if not match:
        return []
    try:
        return json.loads(match.group())
    except json.JSONDecodeError:
        logger.warning("hypotheses: JSON parse failed")
        return []


def _calc_ice(impact: int, confidence: int, ease: int) -> float:
    """Compute ICE score rounded to 1 decimal."""
    return round((impact + confidence + ease) / 3, 1)


def _sanitize(val: str, choices: frozenset[str], default: str) -> str:
    return val if val in choices else default


# ---------------------------------------------------------------------------
# DB helpers
# ---------------------------------------------------------------------------

def _row_to_dict(h: GrowthHypothesis) -> dict[str, Any]:
    return {
        "id": h.id,
        "title": h.title,
        "description": h.description,
        "category": h.category,
        "impact": h.impact,
        "confidence": h.confidence,
        "ease": h.ease,
        "ice_score": h.ice_score,
        "expected_result": h.expected_result,
        "status": h.status,
        "ai_comment": h.ai_comment,
        "is_ai_generated": h.is_ai_generated,
        "created_at": h.created_at.isoformat() if h.created_at else "",
    }


async def _save_hypothesis(
    db: AsyncSession,
    data: dict[str, Any],
    is_ai: bool = False,
) -> GrowthHypothesis:
    impact = int(data.get("impact", 5))
    confidence = int(data.get("confidence", 5))
    ease = int(data.get("ease", 5))
    raw_cat = str(data.get("category", "Прочее")).strip()[:30]
    category = raw_cat if raw_cat else "Прочее"
    h = GrowthHypothesis(
        title=str(data.get("title", ""))[:500],
        description=data.get("description"),
        category=category,
        impact=impact,
        confidence=confidence,
        ease=ease,
        ice_score=_calc_ice(impact, confidence, ease),
        expected_result=data.get("expected_result"),
        status=_sanitize(str(data.get("status", "Новая")), _STATUSES, "Новая"),
        ai_comment=data.get("ai_comment"),
        is_ai_generated=is_ai,
    )
    db.add(h)
    await db.flush()
    await db.refresh(h)
    return h


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

async def get_all(
    db: AsyncSession,
    category: str | None = None,
    status: str | None = None,
) -> list[dict[str, Any]]:
    """Return all hypotheses, optionally filtered."""
    stmt = select(GrowthHypothesis).order_by(
        GrowthHypothesis.ice_score.desc(),
        GrowthHypothesis.created_at.desc(),
    )
    if category:
        stmt = stmt.where(GrowthHypothesis.category == category)
    if status:
        stmt = stmt.where(GrowthHypothesis.status == status)
    rows = (await db.execute(stmt)).scalars().all()
    return [_row_to_dict(r) for r in rows]


async def create_one(
    db: AsyncSession,
    data: HypothesisCreate,
    snapshot: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Create a hypothesis and optionally auto-generate an AI comment."""
    h = await _save_hypothesis(db, data.model_dump(), is_ai=False)
    if snapshot:
        try:
            comment = await _gen_comment(db, snapshot, h.title, h.description or "", h.expected_result or "")
            h.ai_comment = comment
            await db.flush()
        except Exception:
            logger.warning("hypotheses: AI comment generation failed (skipped)")
    await db.commit()
    await db.refresh(h)
    return _row_to_dict(h)


async def generate_from_metrics(
    db: AsyncSession,
    snapshot: dict[str, Any],
) -> list[dict[str, Any]]:
    """Ask DeepSeek to generate hypotheses and persist them."""
    from app.services.pricing_service import get_pricing
    pricing = await get_pricing(db)
    prompt = _GENERATE_PROMPT_TMPL.format(
        snapshot=json.dumps(snapshot, ensure_ascii=False, indent=2),
        b2c_price=int(pricing.get("b2c_pro_price", 990)),
        b2b_price=int(pricing.get("b2b_growth_price", 10990)),
    )
    try:
        raw = await _call_deepseek(prompt, max_tokens=3000)
    except Exception:
        logger.exception("hypotheses: DeepSeek generation failed")
        return []

    items = _parse_json_array(raw)
    saved: list[dict[str, Any]] = []
    for item in items[:12]:
        h = await _save_hypothesis(db, item, is_ai=True)
        saved.append(_row_to_dict(h))
    await db.commit()
    return saved


async def update_one(
    db: AsyncSession,
    hyp_id: int,
    data: HypothesisUpdate,
) -> dict[str, Any] | None:
    """Update editable fields of a hypothesis."""
    stmt = select(GrowthHypothesis).where(GrowthHypothesis.id == hyp_id)
    h = (await db.execute(stmt)).scalar_one_or_none()
    if h is None:
        return None
    patch = data.model_dump(exclude_none=True)
    for key, val in patch.items():
        if key == "category":
            val = _sanitize(str(val), _PREDEFINED_CATEGORIES, h.category)
        if key == "status":
            val = _sanitize(str(val), _STATUSES, h.status)
        setattr(h, key, val)
    needs = {"impact", "confidence", "ease"} & set(patch)
    if needs:
        h.ice_score = _calc_ice(h.impact, h.confidence, h.ease)
    await db.commit()
    await db.refresh(h)
    return _row_to_dict(h)


async def delete_one(db: AsyncSession, hyp_id: int) -> bool:
    """Delete a hypothesis by id."""
    result = await db.execute(
        delete(GrowthHypothesis).where(GrowthHypothesis.id == hyp_id)
    )
    await db.commit()
    return result.rowcount > 0


# ---------------------------------------------------------------------------
# AI comment helper
# ---------------------------------------------------------------------------

async def _gen_comment(
    db: AsyncSession,
    snapshot: dict[str, Any],
    title: str,
    description: str,
    expected_result: str,
) -> str:
    from app.services.pricing_service import get_pricing
    pricing = await get_pricing(db)
    prompt = _COMMENT_PROMPT_TMPL.format(
        snapshot=json.dumps(snapshot, ensure_ascii=False, indent=2),
        title=title,
        description=description,
        expected_result=expected_result,
        b2c_price=int(pricing.get("b2c_pro_price", 990)),
        b2b_price=int(pricing.get("b2b_growth_price", 10990)),
    )
    return await _call_deepseek(prompt, max_tokens=400)
