"""Side-job applications — student intent to participate in open / broadcast jobs."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.side_job import SideJob
from app.models.side_job_assignment import SideJobApplication
from app.services import side_job_antifraud


def _assert_open_state(job: SideJob) -> None:
    if job.mode == "named":
        raise HTTPException(400, "К именной задаче нельзя подать заявку")
    if job.status not in ("PUBLISHED", "MATCHING"):
        raise HTTPException(400, "Заявки принимаются только в статусах PUBLISHED/MATCHING")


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
    return app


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
