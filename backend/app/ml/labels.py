"""Outcome label assignment for ML training.

Converts raw VacancyOutcome events into float relevance scores.
Groups by (user_id, vacancy_id) and takes the max label seen.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.vacancy_outcome import VacancyOutcome

# Label weights per event — stronger signals dominate
EVENT_LABELS: dict[str, float] = {
    "hired": 1.0,
    "offer_sent": 0.7,
    "interview_completed": 0.7,
    "interview_scheduled": 0.5,
    "applied": 0.4,
    "invited": 0.3,
    "rejected_by_employer": 0.0,
    "withdrawn_by_candidate": 0.0,
}

_MIN_LABEL = 0.0
_MAX_LABEL = 1.0


async def load_labels(
    db: AsyncSession,
    window_days: int = 90,
) -> list[dict]:
    """Return list of {user_id, vacancy_id, label} dicts for training window."""
    cutoff = datetime.now(timezone.utc) - timedelta(days=window_days)
    rows = (await db.execute(
        select(VacancyOutcome).where(VacancyOutcome.created_at >= cutoff)
    )).scalars().all()

    pairs: dict[tuple[str, str], float] = {}
    for row in rows:
        key = (row.user_id, row.vacancy_id)
        ev_label = EVENT_LABELS.get(row.event, _MIN_LABEL)
        pairs[key] = max(pairs.get(key, _MIN_LABEL), ev_label)

    return [
        {"user_id": uid, "vacancy_id": vid, "label": lbl}
        for (uid, vid), lbl in pairs.items()
    ]
