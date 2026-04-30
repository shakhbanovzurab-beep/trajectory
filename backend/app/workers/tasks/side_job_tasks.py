"""ARQ tasks for side-job deadline reminders."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.database import async_session
from app.models.side_job import SideJob

logger = logging.getLogger(__name__)

_ACTIVE_STATUSES = {"ASSIGNED", "IN_PROGRESS", "IN_REVIEW", "ON_HOLD"}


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
            )
        )
        jobs = list(rows.scalars())

    for job in jobs:
        logger.info(
            "Deadline 24h: side_job=%s employer=%s student=%s deadline=%s",
            job.id, job.employer_id, job.assigned_student_id, job.deadline,
        )
    return {"checked": len(jobs)}


async def side_job_deadline_overdue(ctx: dict) -> dict:
    """Log jobs whose deadline has passed and are still active."""
    now = datetime.now(timezone.utc)

    async with async_session() as db:
        rows = await db.execute(
            select(SideJob).where(
                SideJob.status.in_(_ACTIVE_STATUSES),
                SideJob.deadline < now,
                SideJob.deadline.isnot(None),
            )
        )
        jobs = list(rows.scalars())

    for job in jobs:
        logger.warning(
            "Deadline overdue: side_job=%s employer=%s student=%s deadline=%s",
            job.id, job.employer_id, job.assigned_student_id, job.deadline,
        )
    return {"overdue": len(jobs)}
