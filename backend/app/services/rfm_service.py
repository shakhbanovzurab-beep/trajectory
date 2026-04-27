"""RFM segmentation for B2C users and B2B employers.

Recency   — days since last activity
Frequency — action count in last 90 days
Monetary  — applications submitted (B2C) / subscription value (B2B)

Each dimension is scored 1-5 (higher = better). Segments are then
assigned from the combined score pattern.
"""

from __future__ import annotations

import logging
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.schemas.metrics import RFMEntry, RFMResponse

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# SQL — raw data
# ---------------------------------------------------------------------------

_SQL_B2C_RAW = text("""
    SELECT
        u.id                                                         AS user_id,
        u.name,
        u.email,
        COALESCE(MAX(pv.timestamp), '2000-01-01'::timestamptz)       AS last_active,
        COALESCE(COUNT(pv.id) FILTER (
            WHERE pv.timestamp >= NOW() - INTERVAL '90 days'
        ), 0)                                                        AS freq_90d,
        COALESCE(COUNT(DISTINCT ii.id), 0)                           AS monetary
    FROM users u
    LEFT JOIN page_views pv       ON pv.user_id = u.id
    LEFT JOIN interview_invitations ii ON ii.candidate_id = u.id
    WHERE u.is_admin = FALSE AND u.is_employer = FALSE
      AND u.email NOT LIKE '%@system.local'
      AND u.email NOT LIKE 'bot%@%'
    GROUP BY u.id, u.name, u.email
    LIMIT 5000
""")

_SQL_B2B_RAW = text("""
    SELECT
        u.id                                                         AS user_id,
        u.name,
        u.email,
        COALESCE(MAX(v.created_at), '2000-01-01'::timestamptz)       AS last_active,
        COALESCE(COUNT(v.id) FILTER (
            WHERE v.created_at >= NOW() - INTERVAL '90 days'
        ), 0)                                                        AS freq_90d,
        COALESCE(SUM(es.price_monthly), 0)                           AS monetary
    FROM users u
    LEFT JOIN vacancies v              ON v.created_by = u.id
    LEFT JOIN employer_subscriptions es ON es.employer_id = u.id
        AND es.status = 'active'
    WHERE u.is_employer = TRUE AND u.is_admin = FALSE
      AND u.email NOT LIKE '%@system.local'
      AND u.email NOT LIKE 'bot%@%'
    GROUP BY u.id, u.name, u.email
    LIMIT 2000
""")

# ---------------------------------------------------------------------------
# Scoring helpers
# ---------------------------------------------------------------------------

_SEGMENT_RULES: list[tuple[str, Any]] = [
    ("Champions",           lambda r, f, m: r >= 4 and f >= 4 and m >= 3),
    ("Loyal",               lambda r, f, m: r >= 3 and f >= 3),
    ("Potential Loyalists", lambda r, f, m: r >= 4 and f <= 2),
    ("New",                 lambda r, f, m: r == 5 and f == 1),
    ("At Risk",             lambda r, f, m: r <= 2 and f >= 2),
    ("Lost",                lambda r, f, m: r <= 2 and f <= 1),
]


def _score_quintile(values: list[float], ascending: bool) -> list[int]:
    """Map each value to a 1-5 score using quintile boundaries."""
    if not values:
        return []
    sorted_vals = sorted(values)
    n = len(sorted_vals)

    def _bucket(v: float) -> int:
        idx = sorted_vals.index(v)
        raw = int(idx / n * 5) + 1
        return min(raw, 5)

    scores = [_bucket(v) for v in values]
    if not ascending:
        scores = [6 - s for s in scores]
    return scores


def _assign_segment(r: int, f: int, m: int) -> str:
    for name, rule in _SEGMENT_RULES:
        if rule(r, f, m):
            return name
    return "Others"


def _build_entries(
    rows: list[Any],
    r_scores: list[int],
    f_scores: list[int],
    m_scores: list[int],
) -> list[RFMEntry]:
    entries: list[RFMEntry] = []
    for i, row in enumerate(rows):
        r, f, m = r_scores[i], f_scores[i], m_scores[i]
        entries.append(RFMEntry(
            user_id=row["user_id"],
            name=row["name"],
            email=row["email"],
            recency_days=round(row["recency_days"], 1),
            frequency=int(row["freq_90d"]),
            monetary=int(row["monetary"]),
            r_score=r,
            f_score=f,
            m_score=m,
            segment=_assign_segment(r, f, m),
        ))
    return entries


def _compute_distribution(entries: list[RFMEntry]) -> dict[str, int]:
    dist: dict[str, int] = {}
    for e in entries:
        dist[e.segment] = dist.get(e.segment, 0) + 1
    return dist


# ---------------------------------------------------------------------------
# Segment computors
# ---------------------------------------------------------------------------

async def _compute_b2c_rfm(db: AsyncSession) -> RFMResponse:
    rows = (await db.execute(_SQL_B2C_RAW)).mappings().all()
    if not rows:
        return RFMResponse(segment_distribution={}, users=[], total=0)

    recency = [
        float((
            __import__("datetime").datetime.utcnow() - r["last_active"].replace(tzinfo=None)
        ).total_seconds() / 86400)
        for r in rows
    ]
    freq = [float(r["freq_90d"]) for r in rows]
    mon = [float(r["monetary"]) for r in rows]

    r_scores = _score_quintile(recency, ascending=False)
    f_scores = _score_quintile(freq, ascending=True)
    m_scores = _score_quintile(mon, ascending=True)

    enriched = [dict(r) | {"recency_days": recency[i]} for i, r in enumerate(rows)]
    entries = _build_entries(enriched, r_scores, f_scores, m_scores)
    return RFMResponse(
        segment_distribution=_compute_distribution(entries),
        users=entries[:200],
        total=len(entries),
    )


async def _compute_b2b_rfm(db: AsyncSession) -> RFMResponse:
    rows = (await db.execute(_SQL_B2B_RAW)).mappings().all()
    if not rows:
        return RFMResponse(segment_distribution={}, users=[], total=0)

    recency = [
        float((
            __import__("datetime").datetime.utcnow() - r["last_active"].replace(tzinfo=None)
        ).total_seconds() / 86400)
        for r in rows
    ]
    freq = [float(r["freq_90d"]) for r in rows]
    mon = [float(r["monetary"]) for r in rows]

    r_scores = _score_quintile(recency, ascending=False)
    f_scores = _score_quintile(freq, ascending=True)
    m_scores = _score_quintile(mon, ascending=True)

    enriched = [dict(r) | {"recency_days": recency[i]} for i, r in enumerate(rows)]
    entries = _build_entries(enriched, r_scores, f_scores, m_scores)
    return RFMResponse(
        segment_distribution=_compute_distribution(entries),
        users=entries[:200],
        total=len(entries),
    )


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

async def get_rfm(db: AsyncSession, segment: str) -> RFMResponse:
    """Return RFM analysis for 'b2c' or 'b2b' segment."""
    if segment == "b2b":
        return await _compute_b2b_rfm(db)
    return await _compute_b2c_rfm(db)
