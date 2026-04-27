"""Cohort retention matrix — weekly, 8 weeks.

Groups users by the ISO week they registered (cohort) and tracks what
percentage were still active (appeared in page_views) in subsequent weeks.

Returns a CohortMatrix where:
  - cohorts: list of "YYYY-Www" strings  (e.g. "2026-W13")
  - matrix:  rows = cohorts, cols = weeks-since-registration (0..7)
             values = % of cohort still active (100.0 for week 0)
  - sizes:   number of users in each cohort
"""

from __future__ import annotations

import logging
from collections import defaultdict
from datetime import datetime
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.schemas.metrics import CohortMatrix

logger = logging.getLogger(__name__)

_MAX_WEEKS = 7  # weeks 0-7 = 8 total columns

_SQL_COHORT = text("""
    WITH cohorts AS (
        SELECT
            id,
            date_trunc('week', created_at) AS cohort_week
        FROM users
        WHERE is_admin = FALSE
          AND created_at >= NOW() - INTERVAL '1 week' * :weeks
    ),
    activity AS (
        SELECT DISTINCT
            user_id,
            date_trunc('week', timestamp) AS active_week
        FROM page_views
        WHERE user_id IS NOT NULL
    )
    SELECT
        TO_CHAR(c.cohort_week, 'IYYY-"W"IW') AS cohort,
        TO_CHAR(a.active_week,  'IYYY-"W"IW') AS active,
        COUNT(DISTINCT c.id)                   AS users
    FROM cohorts c
    JOIN activity a ON a.user_id = c.id
    GROUP BY c.cohort_week, a.active_week
    ORDER BY c.cohort_week, a.active_week
""")

_SQL_COHORT_SIZES = text("""
    SELECT
        TO_CHAR(date_trunc('week', created_at), 'IYYY-"W"IW') AS cohort,
        COUNT(*) AS size
    FROM users
    WHERE is_admin = FALSE
      AND created_at >= NOW() - INTERVAL '1 week' * :weeks
    GROUP BY date_trunc('week', created_at)
    ORDER BY cohort
""")


def _weeks_between(a: str, b: str) -> int:
    """ISO-week distance in whole weeks between cohort 'a' and active week 'b'."""
    try:
        da = datetime.strptime(a + "-1", "%G-W%V-%u")
        db = datetime.strptime(b + "-1", "%G-W%V-%u")
        return max(0, (db - da).days // 7)
    except ValueError:
        return -1


def _build_matrix(
    cohort_order: list[str],
    sizes: dict[str, int],
    raw: list[Any],
    max_age: int,
) -> list[list[float | None]]:
    """Convert raw SQL rows into a percentage retention matrix."""
    activity: dict[str, dict[int, int]] = defaultdict(dict)
    for row in raw:
        age = _weeks_between(row["cohort"], row["active"])
        if 0 <= age <= max_age:
            activity[row["cohort"]][age] = int(row["users"])

    matrix: list[list[float | None]] = []
    for cohort in cohort_order:
        size = sizes.get(cohort, 0) or 1
        row_vals: list[float | None] = []
        for age in range(max_age + 1):
            count = activity[cohort].get(age)
            if count is None:
                row_vals.append(None)
            else:
                row_vals.append(round(count / size * 100, 1))
        matrix.append(row_vals)
    return matrix


async def get_cohort_matrix(db: AsyncSession, weeks: int = 8) -> CohortMatrix:
    """Return cohort retention matrix for the last N weeks."""
    size_rows = (await db.execute(_SQL_COHORT_SIZES, {"weeks": weeks})).mappings().all()
    sizes = {r["cohort"]: int(r["size"]) for r in size_rows}
    cohort_order = sorted(sizes.keys())

    if not cohort_order:
        return CohortMatrix(cohorts=[], matrix=[], sizes=[])

    raw = (await db.execute(_SQL_COHORT, {"weeks": weeks})).mappings().all()
    matrix = _build_matrix(cohort_order, sizes, list(raw), _MAX_WEEKS)

    return CohortMatrix(
        cohorts=cohort_order,
        matrix=matrix,
        sizes=[sizes.get(c, 0) for c in cohort_order],
    )
