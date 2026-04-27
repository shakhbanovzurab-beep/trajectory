"""Detect scheduling conflicts across local and imported events.

Used before creating an InterviewInvitation to warn (not fail) the recruiter
when the slot overlaps something else. Scope: events owned by ``user_id``
that are not cancelled and not equal to ``exclude_event_id``.

Overlap rule: two ranges [a_start, a_end) and [b_start, b_end) overlap iff
``a_start < b_end AND b_start < a_end``. Empty ranges collapse to a point
and never overlap anything.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.calendar import CalendarEvent


@dataclass(frozen=True)
class ConflictRecord:
    """A single overlapping event — surfaced in the UI as a warning."""

    event_id: int
    title: str
    start_at: datetime
    end_at: datetime
    external_source: str | None


async def find_conflicts(
    db: AsyncSession,
    *,
    user_id: str,
    start_at: datetime,
    end_at: datetime,
    exclude_event_id: int | None = None,
) -> tuple[ConflictRecord, ...]:
    """Return all of ``user_id``'s events that overlap the proposed slot."""
    if end_at <= start_at:
        return ()
    stmt = select(CalendarEvent).where(
        and_(
            CalendarEvent.owner_id == user_id,
            CalendarEvent.is_cancelled.is_(False),
            CalendarEvent.start_at < end_at,
            CalendarEvent.end_at > start_at,
        ),
    )
    if exclude_event_id is not None:
        stmt = stmt.where(CalendarEvent.id != exclude_event_id)
    result = await db.execute(stmt)
    return tuple(
        ConflictRecord(
            event_id=ev.id,
            title=ev.title,
            start_at=ev.start_at,
            end_at=ev.end_at,
            external_source=ev.external_source,
        )
        for ev in result.scalars().all()
    )
