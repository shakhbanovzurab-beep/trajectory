"""Side-job applications — student intent to participate in open / broadcast jobs."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.side_job import SideJob
from app.models.side_job_assignment import SideJobApplication, SideJobAssignee
from app.models.user import User
from app.services import side_job_antifraud
from app.services import side_job_card_service
from app.services import side_job_state as state


def _assert_open_state(job: SideJob) -> None:
    if job.mode == "named":
        raise HTTPException(400, "К именной задаче нельзя подать заявку")
    if job.status not in ("PUBLISHED", "MATCHING"):
        raise HTTPException(400, "Заявки принимаются только в статусах PUBLISHED/MATCHING")


async def _assert_not_blocked(db: AsyncSession, student_id: str) -> None:
    user = await db.get(User, student_id)
    if user is None:
        return
    until = user.side_jobs_blocked_until
    if until is None:
        return
    if until.tzinfo is None:
        until = until.replace(tzinfo=timezone.utc)
    if until > datetime.now(timezone.utc):
        raise HTTPException(
            403, "Аккаунт временно ограничен из-за повторных нарушений дедлайнов"
        )


async def apply(
    db: AsyncSession,
    *,
    job: SideJob,
    student_id: str,
    cover_note: str | None,
    ip: str | None = None,
    user_agent: str | None = None,
    fingerprint: str | None = None,
) -> SideJobApplication:
    _assert_open_state(job)
    if job.employer_id == student_id:
        raise HTTPException(400, "Работодатель не может подавать заявку на собственную задачу")
    await _assert_not_blocked(db, student_id)
    existing = (
        await db.execute(
            select(SideJobApplication).where(
                SideJobApplication.side_job_id == job.id,
                SideJobApplication.student_id == student_id,
            )
        )
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(409, "Заявка уже подана")
    app = SideJobApplication(
        side_job_id=job.id,
        student_id=student_id,
        cover_note=cover_note,
        ip=ip,
        user_agent=user_agent,
        device_fingerprint=fingerprint,
    )
    db.add(app)
    await db.flush()
    await side_job_antifraud.recompute(db, job)
    return app


async def withdraw(db: AsyncSession, *, job_id: str, student_id: str) -> SideJobApplication:
    app = await _get_pending_app(db, job_id, student_id)
    app.status = "withdrawn"
    app.reviewed_at = datetime.now(timezone.utc)
    return app


async def list_for_job(db: AsyncSession, job_id: str) -> list[SideJobApplication]:
    rows = await db.execute(
        select(SideJobApplication)
        .where(SideJobApplication.side_job_id == job_id)
        .order_by(SideJobApplication.applied_at.asc())
    )
    return list(rows.scalars())


async def my_application(
    db: AsyncSession, job_id: str, student_id: str
) -> SideJobApplication | None:
    return (
        await db.execute(
            select(SideJobApplication).where(
                SideJobApplication.side_job_id == job_id,
                SideJobApplication.student_id == student_id,
            )
        )
    ).scalar_one_or_none()


async def review(
    db: AsyncSession, *, app_id: int, action: str
) -> SideJobApplication:
    if action not in ("accept", "reject"):
        raise HTTPException(400, "action должен быть 'accept' или 'reject'")
    app = (
        await db.execute(select(SideJobApplication).where(SideJobApplication.id == app_id))
    ).scalar_one_or_none()
    if not app:
        raise HTTPException(404, "Заявка не найдена")
    if app.status != "pending":
        raise HTTPException(400, "Заявка уже обработана")
    app.status = "accepted" if action == "accept" else "rejected"
    app.reviewed_at = datetime.now(timezone.utc)
    if action == "accept":
        job = (
            await db.execute(select(SideJob).where(SideJob.id == app.side_job_id))
        ).scalar_one()
        await _on_application_accepted(db, job, app)
    return app


async def _on_application_accepted(
    db: AsyncSession, job: SideJob, app: SideJobApplication
) -> None:
    """Attach assignee, auto-promote FSM and create primary kanban card."""
    existing_assignee = (
        await db.execute(
            select(SideJobAssignee).where(
                SideJobAssignee.side_job_id == job.id,
                SideJobAssignee.student_id == app.student_id,
                SideJobAssignee.left_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if existing_assignee is None:
        db.add(SideJobAssignee(side_job_id=job.id, student_id=app.student_id))

    is_contest = job.selection_mode == "contest"
    if is_contest:
        await side_job_card_service.ensure_primary_card(
            db, job, actor_id=job.employer_id, assignee_id=app.student_id,
        )
        await _ensure_active_status(db, job)
        return

    if job.assigned_student_id is None:
        job.assigned_student_id = app.student_id
    await _ensure_active_status(db, job)
    await side_job_card_service.ensure_primary_card(
        db, job, actor_id=job.employer_id, assignee_id=job.assigned_student_id,
    )


async def _ensure_active_status(db: AsyncSession, job: SideJob) -> None:
    """Move job into IN_PROGRESS if FSM allows it from current status."""
    target_chain = {
        "PUBLISHED": ["MATCHING", "IN_PROGRESS"],
        "MATCHING": ["IN_PROGRESS"],
    }
    for next_status in target_chain.get(job.status, []):
        if next_status in state.allowed_next(job.status):
            job.status = next_status
            job.updated_at = datetime.now(timezone.utc)


async def _get_pending_app(
    db: AsyncSession, job_id: str, student_id: str
) -> SideJobApplication:
    app = (
        await db.execute(
            select(SideJobApplication).where(
                SideJobApplication.side_job_id == job_id,
                SideJobApplication.student_id == student_id,
                SideJobApplication.status == "pending",
            )
        )
    ).scalar_one_or_none()
    if not app:
        raise HTTPException(404, "Активная заявка не найдена")
    return app
