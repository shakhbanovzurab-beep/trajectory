"""Outcome capture: append-only event log for the recommendation pipeline.

Every state-changing event in the application/interview lifecycle writes a row
to ``vacancy_outcome``.  Phase 3 ML training reads these labelled pairs.

Usage::

    from app.services.outcome_capture_service import record_outcome
    await record_outcome(db, user_id, vacancy_id, "applied", "student")
"""

from __future__ import annotations

import logging

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.vacancy_outcome import VacancyOutcome

logger = logging.getLogger(__name__)

# Canonical event names (keep in sync with plan M04 + Phase 3 label map).
VALID_EVENTS: frozenset[str] = frozenset({
    "applied",
    "invited",
    "interview_scheduled",
    "interview_completed",
    "offer_sent",
    "hired",
    "rejected_by_employer",
    "withdrawn_by_candidate",
})

VALID_ACTORS: frozenset[str] = frozenset({"student", "employer", "system"})


async def record_outcome(
    db: AsyncSession,
    user_id: str,
    vacancy_id: str,
    event: str,
    actor: str = "system",
    meta: dict | None = None,
) -> VacancyOutcome:
    """Insert a single outcome row.  Append-only — never updates.

    Parameters
    ----------
    db:
        Active async session (caller is responsible for commit).
    user_id:
        The *student/candidate* user id — always the subject.
    vacancy_id:
        Vacancy this event relates to.
    event:
        One of :data:`VALID_EVENTS`.
    actor:
        Who triggered the event (``student`` | ``employer`` | ``system``).
    meta:
        Optional JSON payload (e.g. ``{"bucket": "A"}`` for A/B later).

    Returns
    -------
    VacancyOutcome
        The created row (not yet committed — caller should ``await db.commit()``).
    """
    if event not in VALID_EVENTS:
        logger.warning("Unknown outcome event %r, recording anyway", event)
    if actor not in VALID_ACTORS:
        actor = "system"

    row = VacancyOutcome(
        user_id=user_id,
        vacancy_id=vacancy_id,
        event=event,
        actor=actor,
        meta=meta,
    )
    db.add(row)
    logger.info(
        "Outcome recorded: user=%s vacancy=%s event=%s actor=%s",
        user_id, vacancy_id, event, actor,
    )
    return row
