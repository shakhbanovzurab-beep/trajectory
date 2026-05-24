"""ARQ tasks for side-job deadline reminders and overdue handling."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import async_session
from app.models.side_job import SideJob
from app.models.user import User
from app.services import side_job_card_service, side_job_events

logger = logging.getLogger(__name__)

_ACTIVE_STATUSES = {"MATCHING", "IN_PROGRESS", "SUBMITTED", "REVIEW", "REVISION"}
_BREACH_WINDOW_DAYS = 90
_BREACH_THRESHOLD = 3
_BLOCK_DAYS = 30


async def side_job_deadline_24h_reminder(ctx: dict) -> dict:
    """Warn participants when a deadline is within 24 hours."""
    now = datetime.now(timezone.utc)
    window_start = now + timedelta(hours=23)
    window_end = now + timedelta(hours=25)

    async with async_session() as db:
        rows = await db.execute(
            select(SideJob).where(
                SideJob.status.in_(_ACTIVE_STATUSES),
                SideJob.deadline >= window_start,
                SideJob.deadline <= window_end,
                SideJob.overdue_at.is_(None),
            )
        )
        jobs = list(rows.scalars())
        for job in jobs:
            await _emit_24h(db, job)
        await db.commit()
    return {"checked": len(jobs)}


async def side_job_deadline_overdue(ctx: dict) -> dict:
    """Flag jobs whose deadline has passed, apply breach counters and notify."""
    now = datetime.now(timezone.utc)
    async with async_session() as db:
        rows = await db.execute(
            select(SideJob).where(
                SideJob.status.in_(_ACTIVE_STATUSES),
                SideJob.deadline.isnot(None),
                SideJob.deadline < now,
                SideJob.overdue_at.is_(None),
            )
        )
        jobs = list(rows.scalars())
        for job in jobs:
            await _mark_overdue(db, job, now)
        await db.commit()
    return {"overdue": len(jobs)}


async def _emit_24h(db: AsyncSession, job: SideJob) -> None:
    await side_job_events.emit(
        db, job=job, kind="deadline_24h",
        user_ids=side_job_events.participants(job),
        title="До дедлайна 24 часа",
        body=f"«{job.title}» — успейте сдать вовремя",
    )


async def _mark_overdue(db: AsyncSession, job: SideJob, now: datetime) -> None:
    job.overdue_at = now
    job.late_breach_count += 1
    await side_job_card_service.sync_primary_column(
        db, job, "todo", actor_id=job.employer_id,
        assignee_id=job.assigned_student_id,
    )
    student_id = job.assigned_student_id
    if student_id:
        await _bump_student_breach(db, student_id, now)
    await side_job_events.emit(
        db, job=job, kind="overdue",
        user_ids=side_job_events.participants(job),
        title="Дедлайн нарушен",
        body=f"«{job.title}» просрочена — требуется решение работодателя",
    )
    logger.warning(
        "Deadline overdue: side_job=%s employer=%s student=%s deadline=%s",
        job.id, job.employer_id, job.assigned_student_id, job.deadline,
    )


async def _bump_student_breach(db: AsyncSession, student_id: str, now: datetime) -> None:
    user = await db.get(User, student_id)
    if user is None:
        return
    user.late_breach_total = (user.late_breach_total or 0) + 1
    window_start = now - timedelta(days=_BREACH_WINDOW_DAYS)
    breaches_in_window = (
        await db.execute(
            select(func.count(SideJob.id)).where(
                SideJob.assigned_student_id == student_id,
                SideJob.overdue_at.isnot(None),
                SideJob.overdue_at >= window_start,
            )
        )
    ).scalar_one()
    if breaches_in_window >= _BREACH_THRESHOLD:
        user.side_jobs_blocked_until = now + timedelta(days=_BLOCK_DAYS)
