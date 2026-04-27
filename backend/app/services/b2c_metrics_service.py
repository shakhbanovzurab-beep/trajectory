"""B2C analytics metrics computed from existing PostgreSQL tables.

Each public helper function executes one focused SQL query and returns
a plain Python value (float, list, dict). The orchestrator
``get_b2c_metrics`` assembles them into the final schema dict.

Cache key: ``metrics:b2c:{period_days}``  TTL: 300 s.
"""

from __future__ import annotations

import logging
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.cache_service import cache_get, cache_set
from app.services.pricing_service import get_pricing
from app.schemas.metrics import (
    B2CMetrics,
    RetentionMetrics,
    FunnelStage,
    FeatureUsageItem,
    TrafficDay,
    UTMRow,
    MAUPoint,
    UserGrowthPoint,
    DAUMAURatio,
    ChannelRow,
)

logger = logging.getLogger(__name__)

_CACHE_TTL = 300
B2C_PRICE_RUB = 990

# ---------------------------------------------------------------------------
# SQL constants
# ---------------------------------------------------------------------------

_SQL_USER_COUNTS = text("""
    SELECT
        COUNT(*) FILTER (WHERE is_admin = FALSE)                          AS total_users,
        COUNT(*) FILTER (WHERE is_admin = FALSE
            AND created_at >= NOW() - INTERVAL '1 day' * :days)           AS new_users,
        COUNT(*) FILTER (WHERE is_admin = FALSE AND is_verified = TRUE)   AS verified_users
    FROM users
""")

_SQL_RETENTION = text("""
    WITH cohort AS (
        SELECT id, created_at
        FROM users
        WHERE is_admin = FALSE
          AND created_at >= NOW() - INTERVAL '1 day' * :days
    )
    SELECT
        COUNT(DISTINCT c.id)                                              AS base,
        COUNT(DISTINCT pv1.user_id)                                       AS ret_d1,
        COUNT(DISTINCT pv7.user_id)                                       AS ret_d7,
        COUNT(DISTINCT pv30.user_id)                                      AS ret_d30
    FROM cohort c
    LEFT JOIN page_views pv1  ON pv1.user_id  = c.id
        AND pv1.timestamp  BETWEEN c.created_at + INTERVAL '12 hours'
                               AND c.created_at + INTERVAL '2 days'
    LEFT JOIN page_views pv7  ON pv7.user_id  = c.id
        AND pv7.timestamp  BETWEEN c.created_at + INTERVAL '6 days'
                               AND c.created_at + INTERVAL '8 days'
    LEFT JOIN page_views pv30 ON pv30.user_id = c.id
        AND pv30.timestamp BETWEEN c.created_at + INTERVAL '28 days'
                               AND c.created_at + INTERVAL '32 days'
""")

_SQL_CHURN = text("""
    WITH prev AS (
        SELECT DISTINCT user_id FROM page_views
        WHERE timestamp >= date_trunc('month', NOW()) - INTERVAL '1 month'
          AND timestamp <  date_trunc('month', NOW())
          AND user_id IS NOT NULL
    ),
    curr AS (
        SELECT DISTINCT user_id FROM page_views
        WHERE timestamp >= date_trunc('month', NOW())
          AND user_id IS NOT NULL
    )
    SELECT
        COUNT(p.user_id)::float
            / NULLIF(COUNT(*), 0) AS churn_rate
    FROM prev p
    LEFT JOIN curr c ON c.user_id = p.user_id
    WHERE c.user_id IS NULL
""")

_SQL_TTFV = text("""
    SELECT AVG(days_to_first) AS avg_days
    FROM (
        SELECT
            EXTRACT(EPOCH FROM (
                MIN(ii.created_at) - u.created_at
            )) / 86400.0 AS days_to_first
        FROM users u
        JOIN interview_invitations ii ON ii.candidate_id = u.id
        WHERE u.is_admin = FALSE
          AND u.created_at >= NOW() - INTERVAL '1 day' * :days
        GROUP BY u.id, u.created_at
    ) sub
""")

_SQL_SEARCH_SUCCESS = text("""
    WITH search_sess AS (
        SELECT DISTINCT session_id FROM user_event_log
        WHERE event_type = 'search'
          AND created_at >= NOW() - INTERVAL '1 day' * :days
          AND session_id IS NOT NULL
    ),
    view_sess AS (
        SELECT DISTINCT uel.session_id FROM user_event_log uel
        JOIN search_sess ss ON ss.session_id = uel.session_id
        WHERE uel.event_type = 'view_vacancy'
    )
    SELECT
        COUNT(DISTINCT vs.session_id)::float
            / NULLIF(COUNT(DISTINCT ss.session_id), 0) AS rate
    FROM search_sess ss
    LEFT JOIN view_sess vs ON vs.session_id = ss.session_id
""")

_SQL_APPLICATION_RATE = text("""
    SELECT
        COUNT(DISTINCT ii.candidate_id)::float
            / NULLIF((
                SELECT COUNT(*) FROM users WHERE is_admin = FALSE
            ), 0) AS rate
    FROM interview_invitations ii
""")

_SQL_FEATURE_USAGE = text("""
    SELECT event_type, COUNT(*) AS cnt
    FROM user_event_log
    WHERE created_at >= NOW() - INTERVAL '1 day' * :days
    GROUP BY event_type
    ORDER BY cnt DESC
""")

_SQL_DAILY_TRAFFIC = text("""
    SELECT
        DATE(timestamp)                   AS day,
        COUNT(DISTINCT session_id)        AS sessions,
        COUNT(DISTINCT user_id)           AS users
    FROM page_views
    WHERE timestamp >= NOW() - INTERVAL '1 day' * :days
    GROUP BY DATE(timestamp)
    ORDER BY day
""")

_SQL_FUNNEL = text("""
    SELECT
        (SELECT COUNT(*) FROM users WHERE is_admin = FALSE)   AS registered,
        (SELECT COUNT(*) FROM users WHERE is_admin = FALSE AND is_verified = TRUE) AS verified,
        (SELECT COUNT(DISTINCT user_id) FROM user_event_log
            WHERE event_type = 'search' AND user_id IS NOT NULL)  AS searched,
        (SELECT COUNT(DISTINCT candidate_id) FROM interview_invitations) AS applied
""")

_SQL_UTM = text("""
    SELECT
        utm_source                    AS source,
        utm_medium                    AS medium,
        utm_campaign                  AS campaign,
        COUNT(DISTINCT session_id)    AS sessions,
        COUNT(DISTINCT user_id)       AS users
    FROM page_views
    WHERE timestamp >= NOW() - INTERVAL '1 day' * :days
      AND utm_source IS NOT NULL
    GROUP BY utm_source, utm_medium, utm_campaign
    ORDER BY sessions DESC
    LIMIT 20
""")

_SQL_MAU_TREND = text("""
    SELECT
        TO_CHAR(gs.m, 'YYYY-MM')                 AS month,
        COALESCE(COUNT(DISTINCT pv.user_id), 0)  AS mau
    FROM generate_series(
        date_trunc('month', NOW()) - INTERVAL '11 months',
        date_trunc('month', NOW()),
        INTERVAL '1 month'
    ) AS gs(m)
    LEFT JOIN page_views pv
        ON date_trunc('month', pv.timestamp) = gs.m
        AND pv.user_id IS NOT NULL
    GROUP BY gs.m
    ORDER BY gs.m
""")

_SQL_USER_GROWTH_TREND = text("""
    WITH series AS (
        SELECT generate_series(
            date_trunc('month', NOW()) - INTERVAL '11 months',
            date_trunc('month', NOW()),
            INTERVAL '1 month'
        ) AS m
    ),
    monthly_active AS (
        SELECT DISTINCT
            date_trunc('month', pv.timestamp) AS active_month,
            pv.user_id
        FROM page_views pv
        WHERE pv.user_id IS NOT NULL
          AND pv.timestamp >= NOW() - INTERVAL '12 months'
    ),
    user_regs AS (
        SELECT id, date_trunc('month', created_at) AS reg_month
        FROM users WHERE is_admin = FALSE
    )
    SELECT
        TO_CHAR(s.m, 'YYYY-MM') AS month,
        COUNT(DISTINCT ma.user_id) FILTER (
            WHERE ur.reg_month = s.m
        ) AS new_users,
        COUNT(DISTINCT ma.user_id) FILTER (
            WHERE ur.reg_month < s.m
        ) AS returning_users
    FROM series s
    LEFT JOIN monthly_active ma ON ma.active_month = s.m
    LEFT JOIN user_regs ur ON ur.id = ma.user_id
    GROUP BY s.m
    ORDER BY s.m
""")

_SQL_DAU_MAU_TREND = text("""
    WITH series AS (
        SELECT generate_series(
            date_trunc('month', NOW()) - INTERVAL '11 months',
            date_trunc('month', NOW()),
            INTERVAL '1 month'
        ) AS m
    ),
    daily AS (
        SELECT
            date_trunc('month', timestamp) AS month,
            DATE(timestamp)                AS day,
            COUNT(DISTINCT user_id)        AS dau
        FROM page_views
        WHERE user_id IS NOT NULL
          AND timestamp >= NOW() - INTERVAL '12 months'
        GROUP BY date_trunc('month', timestamp), DATE(timestamp)
    ),
    monthly AS (
        SELECT
            date_trunc('month', timestamp) AS month,
            COUNT(DISTINCT user_id)        AS mau
        FROM page_views
        WHERE user_id IS NOT NULL
          AND timestamp >= NOW() - INTERVAL '12 months'
        GROUP BY date_trunc('month', timestamp)
    )
    SELECT
        TO_CHAR(s.m, 'YYYY-MM') AS month,
        ROUND(
            COALESCE(AVG(d.dau), 0) / NULLIF(mo.mau, 0) * 100, 1
        ) AS ratio
    FROM series s
    LEFT JOIN daily d   ON d.month = s.m
    LEFT JOIN monthly mo ON mo.month = s.m
    GROUP BY s.m, mo.mau
    ORDER BY s.m
""")

_SQL_CHANNELS = text("""
    SELECT
        COALESCE(utm_source, 'Прямой заход') AS channel,
        COUNT(DISTINCT session_id)           AS sessions,
        COUNT(DISTINCT user_id)              AS users
    FROM page_views
    WHERE timestamp >= NOW() - INTERVAL '1 day' * :days
    GROUP BY COALESCE(utm_source, 'Прямой заход')
    ORDER BY sessions DESC
    LIMIT 10
""")


# ---------------------------------------------------------------------------
# Helpers — each fetches one metric
# ---------------------------------------------------------------------------

async def _user_counts(db: AsyncSession, days: int) -> dict[str, int]:
    row = (await db.execute(_SQL_USER_COUNTS, {"days": days})).mappings().one()
    return {
        "total_users": int(row["total_users"] or 0),
        "new_users": int(row["new_users"] or 0),
        "verified_users": int(row["verified_users"] or 0),
    }


async def _retention(db: AsyncSession, days: int) -> RetentionMetrics:
    row = (await db.execute(_SQL_RETENTION, {"days": days})).mappings().one()
    base = float(row["base"] or 1)
    return RetentionMetrics(
        d1=round(float(row["ret_d1"] or 0) / base * 100, 2),
        d7=round(float(row["ret_d7"] or 0) / base * 100, 2),
        d30=round(float(row["ret_d30"] or 0) / base * 100, 2),
    )


async def _churn(db: AsyncSession) -> float:
    row = (await db.execute(_SQL_CHURN)).mappings().one()
    return round(float(row["churn_rate"] or 0) * 100, 2)


async def _ttfv(db: AsyncSession, days: int) -> float | None:
    row = (await db.execute(_SQL_TTFV, {"days": days})).mappings().one()
    raw = row["avg_days"]
    return round(float(raw), 1) if raw is not None else None


async def _search_success(db: AsyncSession, days: int) -> float:
    row = (await db.execute(_SQL_SEARCH_SUCCESS, {"days": days})).mappings().one()
    return round(float(row["rate"] or 0) * 100, 2)


async def _application_rate(db: AsyncSession) -> float:
    row = (await db.execute(_SQL_APPLICATION_RATE)).mappings().one()
    return round(float(row["rate"] or 0) * 100, 2)


async def _feature_usage(db: AsyncSession, days: int) -> list[FeatureUsageItem]:
    rows = (await db.execute(_SQL_FEATURE_USAGE, {"days": days})).mappings().all()
    return [FeatureUsageItem(event_type=r["event_type"], count=int(r["cnt"])) for r in rows]


async def _daily_traffic(db: AsyncSession, days: int) -> list[TrafficDay]:
    rows = (await db.execute(_SQL_DAILY_TRAFFIC, {"days": days})).mappings().all()
    return [
        TrafficDay(
            date=str(r["day"]),
            sessions=int(r["sessions"] or 0),
            users=int(r["users"] or 0),
        )
        for r in rows
    ]


async def _funnel(db: AsyncSession) -> list[FunnelStage]:
    row = (await db.execute(_SQL_FUNNEL)).mappings().one()
    registered = int(row["registered"] or 0)
    steps: list[tuple[str, int]] = [
        ("Регистрация", registered),
        ("Верификация email", int(row["verified"] or 0)),
        ("Первый поиск", int(row["searched"] or 0)),
        ("Первая заявка", int(row["applied"] or 0)),
    ]
    result: list[FunnelStage] = []
    for label, count in steps:
        rate = round(count / registered * 100, 2) if registered else 0.0
        result.append(FunnelStage(label=label, count=count, rate=rate))
    return result


async def _utm(db: AsyncSession, days: int) -> list[UTMRow]:
    rows = (await db.execute(_SQL_UTM, {"days": days})).mappings().all()
    return [
        UTMRow(
            source=r["source"],
            medium=r["medium"],
            campaign=r["campaign"],
            sessions=int(r["sessions"] or 0),
            users=int(r["users"] or 0),
        )
        for r in rows
    ]


async def _mau_trend(db: AsyncSession) -> list[MAUPoint]:
    rows = (await db.execute(_SQL_MAU_TREND)).mappings().all()
    return [MAUPoint(month=r["month"], mau=int(r["mau"] or 0)) for r in rows]


async def _user_growth_trend(db: AsyncSession) -> list[UserGrowthPoint]:
    rows = (await db.execute(_SQL_USER_GROWTH_TREND)).mappings().all()
    return [
        UserGrowthPoint(
            month=r["month"],
            new_users=int(r["new_users"] or 0),
            returning_users=int(r["returning_users"] or 0),
        )
        for r in rows
    ]


async def _dau_mau_trend(db: AsyncSession) -> list[DAUMAURatio]:
    rows = (await db.execute(_SQL_DAU_MAU_TREND)).mappings().all()
    return [DAUMAURatio(month=r["month"], ratio=float(r["ratio"] or 0)) for r in rows]


async def _acquisition_channels(db: AsyncSession, days: int) -> list[ChannelRow]:
    rows = (await db.execute(_SQL_CHANNELS, {"days": days})).mappings().all()
    total = sum(int(r["sessions"] or 0) for r in rows) or 1
    return [
        ChannelRow(
            channel=r["channel"],
            sessions=int(r["sessions"] or 0),
            users=int(r["users"] or 0),
            pct=round(int(r["sessions"] or 0) / total * 100, 1),
        )
        for r in rows
    ]


def _ltv_rub(churn_rate: float, price_rub: float) -> float:
    """Estimate B2C LTV in RUB based on monthly price."""
    if churn_rate > 0:
        return round(price_rub / (churn_rate / 100), 0)
    return float(price_rub * 24)


# ---------------------------------------------------------------------------
# Orchestrator
# ---------------------------------------------------------------------------

async def get_b2c_metrics(db: AsyncSession, period_days: int = 30) -> dict[str, Any]:
    """Return all B2C metrics, using cache when available."""
    cache_key = f"metrics:b2c:{period_days}"
    cached = await cache_get(cache_key)
    if cached:
        return cached

    counts = await _user_counts(db, period_days)
    ret = await _retention(db, period_days)
    churn = await _churn(db)
    ttfv = await _ttfv(db, period_days)
    ss_rate = await _search_success(db, period_days)
    app_rate = await _application_rate(db)
    features = await _feature_usage(db, period_days)
    traffic = await _daily_traffic(db, period_days)
    funnel_data = await _funnel(db)
    utm_data = await _utm(db, period_days)
    mau = await _mau_trend(db)
    growth = await _user_growth_trend(db)
    dau_mau = await _dau_mau_trend(db)
    channels = await _acquisition_channels(db, period_days)

    pricing = await get_pricing(db)
    b2c_price = float(pricing.get("b2c_pro_price", B2C_PRICE_RUB))

    result = B2CMetrics(
        period_days=period_days,
        total_users=counts["total_users"],
        new_users=counts["new_users"],
        verified_users=counts["verified_users"],
        retention=ret,
        churn_rate_monthly=churn,
        ttfv_days=ttfv,
        search_success_rate=ss_rate,
        application_rate=app_rate,
        feature_usage=features,
        daily_traffic=traffic,
        funnel=funnel_data,
        utm_campaigns=utm_data,
        mau_trend=mau,
        user_growth_trend=growth,
        dau_mau_trend=dau_mau,
        acquisition_channels=channels,
        ltv_rub=_ltv_rub(churn, b2c_price),
        b2c_price_rub=b2c_price,
    ).model_dump()

    await cache_set(cache_key, result, ttl=_CACHE_TTL)
    return result
