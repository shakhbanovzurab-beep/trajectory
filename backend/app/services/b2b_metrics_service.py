"""B2B analytics metrics computed from PostgreSQL tables.

Pulls data from employer_subscriptions, vacancies, interview_invitations,
users and the raw ai_token_usage table.

Cache key: ``metrics:b2b:{period_days}``  TTL: 300 s.
"""

from __future__ import annotations

import logging
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.cache_service import cache_get, cache_set
from app.services.pricing_service import get_pricing
from app.schemas.metrics import B2BMetrics, MRRPoint

logger = logging.getLogger(__name__)

_CACHE_TTL = 300
B2B_PRICE_RUB = 10990  # fallback

# ---------------------------------------------------------------------------
# SQL constants
# ---------------------------------------------------------------------------

_SQL_MRR = text("""
    SELECT
        COALESCE(SUM(price_monthly), 0)  AS mrr,
        COUNT(*)                          AS active_count
    FROM employer_subscriptions
    WHERE status = 'active'
""")

_SQL_LTV_DURATION = text("""
    SELECT AVG(
        EXTRACT(EPOCH FROM (
            COALESCE(cancelled_at, NOW()) - started_at
        )) / 2592000.0
    ) AS avg_months
    FROM employer_subscriptions
""")

_SQL_EMPLOYER_CHURN = text("""
    WITH month_start AS (
        SELECT COUNT(*) AS active_start
        FROM employer_subscriptions
        WHERE status IN ('active', 'cancelled')
          AND started_at < date_trunc('month', NOW())
          AND (cancelled_at IS NULL
               OR cancelled_at >= date_trunc('month', NOW()))
    ),
    churned AS (
        SELECT COUNT(*) AS cnt
        FROM employer_subscriptions
        WHERE status = 'cancelled'
          AND cancelled_at >= date_trunc('month', NOW())
    )
    SELECT
        churned.cnt::float
            / NULLIF(month_start.active_start, 0) AS churn_rate,
        churned.cnt AS churned_count
    FROM month_start, churned
""")

_SQL_CHURN_REVENUE = text("""
    SELECT COALESCE(SUM(price_monthly), 0) AS lost_mrr
    FROM employer_subscriptions
    WHERE status = 'cancelled'
      AND cancelled_at >= NOW() - INTERVAL '1 day' * :days
""")

_SQL_BURN_RATE = text("""
    SELECT COALESCE(SUM(cost_usd), 0) AS burn
    FROM ai_token_usage
    WHERE created_at >= date_trunc('month', NOW())
""")

_SQL_SALES_CYCLE = text("""
    SELECT AVG(days_to_first) AS avg_days
    FROM (
        SELECT
            EXTRACT(EPOCH FROM (
                MIN(v.created_at) - u.created_at
            )) / 86400.0 AS days_to_first
        FROM users u
        JOIN vacancies v ON v.created_by = u.id
        WHERE u.is_employer = TRUE
          AND u.is_admin = FALSE
        GROUP BY u.id, u.created_at
        HAVING MIN(v.created_at) > u.created_at
    ) sub
""")

_SQL_ACTIVE_EMPLOYERS = text("""
    SELECT COUNT(DISTINCT employer_id) AS cnt
    FROM (
        SELECT created_by AS employer_id FROM vacancies
        WHERE created_at >= NOW() - INTERVAL '1 day' * :days
          AND created_by IS NOT NULL
        UNION
        SELECT employer_id FROM interview_invitations
        WHERE created_at >= NOW() - INTERVAL '1 day' * :days
    ) sub
""")

_SQL_VACANCY_METRICS = text("""
    SELECT
        COUNT(DISTINCT ii.vacancy_id)::float
            / NULLIF(COUNT(DISTINCT v.id), 0) AS fill_rate,
        COUNT(ii.id)::float
            / NULLIF(COUNT(DISTINCT ii.vacancy_id), 0) AS avg_candidates
    FROM vacancies v
    LEFT JOIN interview_invitations ii
        ON ii.vacancy_id = v.id AND ii.status = 'accepted'
    WHERE v.archived = FALSE
""")

_SQL_MRR_TREND = text("""
    SELECT
        TO_CHAR(date_trunc('month', gs.month), 'YYYY-MM') AS month,
        COALESCE(SUM(es.price_monthly), 0)               AS mrr
    FROM generate_series(
        date_trunc('month', NOW()) - INTERVAL '5 months',
        date_trunc('month', NOW()),
        INTERVAL '1 month'
    ) AS gs(month)
    LEFT JOIN employer_subscriptions es
        ON es.status = 'active'
        AND es.started_at <= gs.month + INTERVAL '1 month'
        AND (es.cancelled_at IS NULL OR es.cancelled_at > gs.month)
    GROUP BY gs.month
    ORDER BY gs.month
""")


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

async def _mrr_arr_arpu(db: AsyncSession) -> dict[str, float]:
    row = (await db.execute(_SQL_MRR)).mappings().one()
    mrr = float(row["mrr"] or 0)
    active = int(row["active_count"] or 0)
    return {
        "mrr": round(mrr, 2),
        "arr": round(mrr * 12, 2),
        "arpu": round(mrr / active, 2) if active else 0.0,
        "active_subscriptions": active,
    }


async def _ltv(db: AsyncSession, arpu: float) -> float:
    row = (await db.execute(_SQL_LTV_DURATION)).mappings().one()
    avg_months = float(row["avg_months"] or 0)
    return round(arpu * avg_months, 2)


async def _employer_churn(db: AsyncSession) -> dict[str, float]:
    row = (await db.execute(_SQL_EMPLOYER_CHURN)).mappings().one()
    return {
        "employer_churn_rate": round(float(row["churn_rate"] or 0) * 100, 2),
    }


async def _churn_revenue(db: AsyncSession, days: int) -> float:
    row = (await db.execute(_SQL_CHURN_REVENUE, {"days": days})).mappings().one()
    return round(float(row["lost_mrr"] or 0), 2)


async def _burn_rate(db: AsyncSession) -> float:
    row = (await db.execute(_SQL_BURN_RATE)).mappings().one()
    return round(float(row["burn"] or 0), 4)


async def _sales_cycle(db: AsyncSession) -> float | None:
    row = (await db.execute(_SQL_SALES_CYCLE)).mappings().one()
    raw = row["avg_days"]
    return round(float(raw), 1) if raw is not None else None


async def _active_employers(db: AsyncSession, days: int) -> int:
    row = (await db.execute(_SQL_ACTIVE_EMPLOYERS, {"days": days})).mappings().one()
    return int(row["cnt"] or 0)


async def _vacancy_metrics(db: AsyncSession) -> dict[str, float]:
    row = (await db.execute(_SQL_VACANCY_METRICS)).mappings().one()
    return {
        "vacancy_fill_rate": round(float(row["fill_rate"] or 0) * 100, 2),
        "avg_candidates_per_vacancy": round(float(row["avg_candidates"] or 0), 2),
    }


async def _mrr_trend(db: AsyncSession) -> list[MRRPoint]:
    rows = (await db.execute(_SQL_MRR_TREND)).mappings().all()
    return [MRRPoint(month=r["month"], mrr=float(r["mrr"] or 0)) for r in rows]


# ---------------------------------------------------------------------------
# Orchestrator
# ---------------------------------------------------------------------------

async def get_b2b_metrics(db: AsyncSession, period_days: int = 30) -> dict[str, Any]:
    """Return all B2B metrics, using cache when available."""
    cache_key = f"metrics:b2b:{period_days}"
    cached = await cache_get(cache_key)
    if cached:
        return cached

    fin = await _mrr_arr_arpu(db)
    ltv_val = await _ltv(db, fin["arpu"])
    churn = await _employer_churn(db)
    churn_rev = await _churn_revenue(db, period_days)
    burn = await _burn_rate(db)
    sc = await _sales_cycle(db)
    active_emp = await _active_employers(db, period_days)
    vac = await _vacancy_metrics(db)
    trend = await _mrr_trend(db)

    pricing = await get_pricing(db)
    b2b_price = pricing.get("b2b_growth_price", B2B_PRICE_RUB)

    result = B2BMetrics(
        period_days=period_days,
        mrr=fin["mrr"],
        arr=fin["arr"],
        arpu=fin["arpu"],
        active_subscriptions=fin["active_subscriptions"],
        employer_churn_rate=churn["employer_churn_rate"],
        churn_revenue=churn_rev,
        ltv=ltv_val,
        burn_rate_monthly=burn,
        active_employers=active_emp,
        sales_cycle_days=sc,
        vacancy_fill_rate=vac["vacancy_fill_rate"],
        avg_candidates_per_vacancy=vac["avg_candidates_per_vacancy"],
        mrr_trend=trend,
        b2b_price_rub=b2b_price,
    ).model_dump()

    await cache_set(cache_key, result, ttl=_CACHE_TTL)
    return result
