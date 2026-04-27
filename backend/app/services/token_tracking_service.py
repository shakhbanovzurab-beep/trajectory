"""Token usage tracking for DeepSeek and GPT-4o API calls.

Records per-call token consumption, computes USD and RUB costs,
and provides daily aggregates for the admin dashboard.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, List

from sqlalchemy import text

from app.database import async_session

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Pricing (USD per 1 000 000 tokens)
# ---------------------------------------------------------------------------

USD_RUB = 90.0  # approximate; update as needed

_PRICE: Dict[str, Dict[str, float]] = {
    "deepseek-chat": {"input": 0.14, "output": 0.28},
    "gpt-4o":        {"input": 2.50, "output": 10.00},
    "tts-1":         {"input": 0.0,  "output": 15.00},  # $15/M chars (output only)
}

_MODEL_GROUP: Dict[str, str] = {
    "deepseek-chat": "deepseek",
    "gpt-4o":        "gpt-4o",
    "tts-1":         "gpt-4o",   # bucket TTS under gpt-4o group
}


def _calc_cost_usd(model: str, prompt_tokens: int, completion_tokens: int) -> float:
    price = _PRICE.get(model, {"input": 0.0, "output": 0.0})
    return (prompt_tokens * price["input"] + completion_tokens * price["output"]) / 1_000_000


# ---------------------------------------------------------------------------
# Write
# ---------------------------------------------------------------------------


async def record(
    model: str,
    service: str,
    prompt_tokens: int,
    completion_tokens: int,
) -> None:
    """Persist one API call's token usage (fire-and-forget; swallows errors)."""
    total = prompt_tokens + completion_tokens
    cost_usd = _calc_cost_usd(model, prompt_tokens, completion_tokens)
    group = _MODEL_GROUP.get(model, model)
    try:
        async with async_session() as db:
            await db.execute(
                text("""
                    INSERT INTO ai_token_usage
                        (model, model_group, service,
                         prompt_tokens, completion_tokens, total_tokens,
                         cost_usd, cost_rub)
                    VALUES
                        (:model, :group, :service,
                         :pt, :ct, :total,
                         :usd, :rub)
                """),
                {
                    "model": model, "group": group, "service": service,
                    "pt": prompt_tokens, "ct": completion_tokens, "total": total,
                    "usd": cost_usd, "rub": cost_usd * USD_RUB,
                },
            )
            await db.commit()
    except Exception:
        logger.exception("token_tracking: failed to record usage")


# ---------------------------------------------------------------------------
# Read — admin dashboard
# ---------------------------------------------------------------------------


async def daily_stats(days: int = 30) -> List[Dict[str, Any]]:
    """Return daily token/cost aggregates grouped by model_group for the last N days."""
    async with async_session() as db:
        rows = await db.execute(
            text("""
                SELECT
                    DATE(created_at) AS day,
                    model_group,
                    SUM(prompt_tokens)     AS prompt_tokens,
                    SUM(completion_tokens) AS completion_tokens,
                    SUM(total_tokens)      AS total_tokens,
                    SUM(cost_usd)          AS cost_usd,
                    SUM(cost_rub)          AS cost_rub,
                    COUNT(*)               AS calls
                FROM ai_token_usage
                WHERE created_at >= NOW() - INTERVAL '1 day' * :days
                GROUP BY day, model_group
                ORDER BY day DESC, model_group
            """),
            {"days": days},
        )
        return [dict(r) for r in rows.mappings()]


async def totals() -> Dict[str, Any]:
    """Return all-time totals by model_group."""
    async with async_session() as db:
        rows = await db.execute(
            text("""
                SELECT
                    model_group,
                    SUM(total_tokens) AS total_tokens,
                    SUM(cost_usd)     AS cost_usd,
                    SUM(cost_rub)     AS cost_rub,
                    COUNT(*)          AS calls
                FROM ai_token_usage
                GROUP BY model_group
            """),
        )
        return {r["model_group"]: dict(r) for r in rows.mappings()}
