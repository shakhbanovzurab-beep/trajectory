"""Conflict detection math — pure overlap semantics, no DB rows needed.

We stand up a tiny in-memory SQLite schema so we don't need Postgres; the
CalendarEvent columns we touch are portable.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from sqlalchemy import MetaData, Column, Integer, String, Text, Boolean, DateTime
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.orm import declarative_base

from app.services.calendar.conflict_detector import find_conflicts

_Base = declarative_base(metadata=MetaData())


class _ConflictTestEvent(_Base):
    __tablename__ = "calendar_events"
    id = Column(Integer, primary_key=True, autoincrement=True)
    owner_id = Column(String, nullable=False)
    title = Column(String(300), nullable=False)
    description = Column(Text, nullable=True)
    start_at = Column(DateTime, nullable=False)
    end_at = Column(DateTime, nullable=False)
    location = Column(String(500), nullable=True)
    color = Column(String(20), default="#2563eb")
    event_type = Column(String(20), default="meeting")
    meeting_room_id = Column(String(36), nullable=True)
    participants = Column(String, nullable=True)
    reminders = Column(String, nullable=True)
    is_cancelled = Column(Boolean, default=False)
    external_source = Column(String(30), nullable=True)
    parent_event_id = Column(Integer, nullable=True)
    created_at = Column(DateTime, nullable=True)
    updated_at = Column(DateTime, nullable=True)


@pytest_asyncio.fixture
async def db_session(monkeypatch: pytest.MonkeyPatch) -> AsyncSession:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(_Base.metadata.create_all)
    # Swap the real CalendarEvent for our portable shim so find_conflicts
    # operates on the same table.
    from app.services.calendar import conflict_detector as cd
    monkeypatch.setattr(cd, "CalendarEvent", _ConflictTestEvent)
    async with AsyncSession(engine) as session:
        yield session
    await engine.dispose()


async def _seed(session: AsyncSession, **kw) -> int:
    event = _ConflictTestEvent(**kw)
    session.add(event)
    await session.commit()
    await session.refresh(event)
    return event.id


async def test_empty_slot_returns_nothing(db_session: AsyncSession):
    start = datetime(2026, 5, 1, 10, 0, tzinfo=timezone.utc)
    conflicts = await find_conflicts(
        db_session, user_id="u", start_at=start, end_at=start + timedelta(hours=1),
    )
    assert conflicts == ()


async def test_zero_length_slot_never_conflicts(db_session: AsyncSession):
    t = datetime(2026, 5, 1, 10, 0, tzinfo=timezone.utc)
    await _seed(
        db_session, owner_id="u", title="X",
        start_at=t - timedelta(hours=1), end_at=t + timedelta(hours=1),
    )
    assert await find_conflicts(db_session, user_id="u", start_at=t, end_at=t) == ()


async def test_overlap_is_flagged(db_session: AsyncSession):
    base = datetime(2026, 5, 1, 9, 0, tzinfo=timezone.utc)
    await _seed(
        db_session, owner_id="u", title="1:1 with mentor",
        start_at=base, end_at=base + timedelta(hours=1),
    )
    conflicts = await find_conflicts(
        db_session,
        user_id="u",
        start_at=base + timedelta(minutes=30),
        end_at=base + timedelta(minutes=90),
    )
    assert len(conflicts) == 1
    assert conflicts[0].title == "1:1 with mentor"


async def test_adjacent_slots_do_not_conflict(db_session: AsyncSession):
    base = datetime(2026, 5, 1, 9, 0, tzinfo=timezone.utc)
    await _seed(
        db_session, owner_id="u", title="early",
        start_at=base, end_at=base + timedelta(hours=1),
    )
    assert await find_conflicts(
        db_session,
        user_id="u",
        start_at=base + timedelta(hours=1),
        end_at=base + timedelta(hours=2),
    ) == ()


async def test_cancelled_events_are_ignored(db_session: AsyncSession):
    base = datetime(2026, 5, 1, 9, 0, tzinfo=timezone.utc)
    await _seed(
        db_session, owner_id="u", title="cancelled",
        start_at=base, end_at=base + timedelta(hours=1),
        is_cancelled=True,
    )
    assert await find_conflicts(
        db_session,
        user_id="u",
        start_at=base + timedelta(minutes=10),
        end_at=base + timedelta(minutes=50),
    ) == ()


async def test_other_users_events_are_not_counted(db_session: AsyncSession):
    base = datetime(2026, 5, 1, 9, 0, tzinfo=timezone.utc)
    await _seed(
        db_session, owner_id="other", title="someone else",
        start_at=base, end_at=base + timedelta(hours=1),
    )
    assert await find_conflicts(
        db_session,
        user_id="u",
        start_at=base + timedelta(minutes=10),
        end_at=base + timedelta(minutes=50),
    ) == ()


async def test_excluded_event_is_dropped(db_session: AsyncSession):
    base = datetime(2026, 5, 1, 9, 0, tzinfo=timezone.utc)
    event_id = await _seed(
        db_session, owner_id="u", title="self",
        start_at=base, end_at=base + timedelta(hours=1),
    )
    assert await find_conflicts(
        db_session,
        user_id="u",
        start_at=base + timedelta(minutes=10),
        end_at=base + timedelta(minutes=50),
        exclude_event_id=event_id,
    ) == ()
