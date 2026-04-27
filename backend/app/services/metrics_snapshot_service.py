"""Aggregated metrics snapshot for the DeepSeek AI analyst.

Fetches key B2C, B2B and RFM data and returns a compact dict
that fits comfortably in a DeepSeek system prompt.
"""

from __future__ import annotations

import logging
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.services.b2c_metrics_service import get_b2c_metrics
from app.services.b2b_metrics_service import get_b2b_metrics
from app.services.rfm_service import get_rfm

logger = logging.getLogger(__name__)


def _trim_b2c(data: dict[str, Any]) -> dict[str, Any]:
    """Return a compact subset of B2C metrics for the AI prompt."""
    return {
        "period_days": data.get("period_days"),
        "total_users": data.get("total_users"),
        "new_users": data.get("new_users"),
        "verified_users": data.get("verified_users"),
        "retention": data.get("retention"),
        "churn_rate_monthly_pct": data.get("churn_rate_monthly"),
        "ttfv_days": data.get("ttfv_days"),
        "search_success_rate_pct": data.get("search_success_rate"),
        "application_rate_pct": data.get("application_rate"),
        "funnel": data.get("funnel"),
        "top_features": (data.get("feature_usage") or [])[:5],
        "top_utm": (data.get("utm_campaigns") or [])[:5],
    }


def _trim_b2b(data: dict[str, Any]) -> dict[str, Any]:
    """Return a compact subset of B2B metrics for the AI prompt."""
    return {
        "period_days": data.get("period_days"),
        "mrr": data.get("mrr"),
        "arr": data.get("arr"),
        "arpu": data.get("arpu"),
        "active_subscriptions": data.get("active_subscriptions"),
        "employer_churn_rate_pct": data.get("employer_churn_rate"),
        "churn_revenue": data.get("churn_revenue"),
        "ltv": data.get("ltv"),
        "burn_rate_monthly_usd": data.get("burn_rate_monthly"),
        "active_employers": data.get("active_employers"),
        "sales_cycle_days": data.get("sales_cycle_days"),
        "vacancy_fill_rate_pct": data.get("vacancy_fill_rate"),
        "avg_candidates_per_vacancy": data.get("avg_candidates_per_vacancy"),
        "mrr_trend": (data.get("mrr_trend") or [])[-3:],
    }


def _trim_rfm(data: dict[str, Any]) -> dict[str, Any]:
    """Return segment distribution only (no full user list)."""
    return {
        "segment_distribution": data.get("segment_distribution", {}),
        "total_users": data.get("total"),
    }


async def get_metrics_snapshot(
    db: AsyncSession,
    period_days: int = 30,
) -> dict[str, Any]:
    """Return a compact snapshot of all key metrics for AI context."""
    try:
        b2c = await get_b2c_metrics(db, period_days)
    except Exception:
        logger.exception("snapshot: b2c metrics failed")
        b2c = {}

    try:
        b2b = await get_b2b_metrics(db, period_days)
    except Exception:
        logger.exception("snapshot: b2b metrics failed")
        b2b = {}

    try:
        rfm_b2c = (await get_rfm(db, "b2c")).model_dump()
    except Exception:
        logger.exception("snapshot: rfm b2c failed")
        rfm_b2c = {}

    try:
        rfm_b2b = (await get_rfm(db, "b2b")).model_dump()
    except Exception:
        logger.exception("snapshot: rfm b2b failed")
        rfm_b2b = {}

    return {
        "b2c": _trim_b2c(b2c),
        "b2b": _trim_b2b(b2b),
        "rfm_b2c": _trim_rfm(rfm_b2c),
        "rfm_b2b": _trim_rfm(rfm_b2b),
    }
