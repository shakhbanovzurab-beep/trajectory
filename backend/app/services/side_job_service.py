"""Side-job lifecycle service — create / update / transition + access guards."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.side_job import SideJob, SideJobInvitation
from app.models.side_job_assignment import SideJobApplication, SideJobAssignee
from app.schemas.side_job import SideJobCreate, SideJobUpdate
from app.services import side_job_state as state
from app.services import side_job_templates as templates


def _resolve_template_requirements(data: SideJobCreate) -> dict:
    if data.submission_requirements is not None:
        return data.submission_requirements.model_dump()
    return templates.to_dict(templates.get_template(data.template))


def _build_compensation(data: SideJobCreate) -> dict:
    base = data.compensation.model_dump()
    if data.total_budget is not None and base.get("amount") is None:
        base["amount"] = float(data.total_budget)
    if data.currency:
        base["currency"] = data.currency
    return base


def _validate_named_mode(data: SideJobCreate) -> None:
    if data.mode == "named" and not data.student_id:
        raise HTTPException(400, "Для режима 'named' требуется student_id")
    if data.mode != "named" and data.student_id:
        raise HTTPException(400, "student_id допустим только в режиме 'named'")


async def create_side_job(
    db: AsyncSession,
    employer_id: str,
    data: SideJobCreate,
) -> SideJob:
    _validate_named_mode(data)
    job = SideJob(
        id=str(uuid.uuid4()),
        employer_id=employer_id,
        title=data.title,
        description=data.description,
        template=data.template,
        mode=data.mode,
        assignment_kind=data.assignment_kind,
        selection_mode=data.selection_mode,
        payment_rule=data.payment_rule,
        winner_count=data.winner_count,
        total_budget=data.total_budget,
        currency=data.currency,
        documentation_section=data.documentation_section,
        tool_requirements=[r.model_dump() for r in data.tool_requirements],
        submission_requirements=_resolve_template_requirements(data),
        deadline=data.deadline,
        compensation=_build_compensation(data),
        status="DRAFT",
        terms_version="2.0",
    )
    db.add(job)
    if data.mode == "named" and data.student_id:
        db.add(SideJobInvitation(
            side_job_id=job.id,
            student_id=data.student_id,
            status="pending",
        ))
    return job


async def update_side_job(
    db: AsyncSession,
    job: SideJob,
    data: SideJobUpdate,
) -> SideJob:
    if job.status not in ("DRAFT", "PUBLISHED"):
        raise HTTPException(400, "Изменять можно только черновик или опубликованную задачу")
    payload = data.model_dump(exclude_none=True)
    if "tool_requirements" in payload:
        payload["tool_requirements"] = [
            r.model_dump() if hasattr(r, "model_dump") else r for r in payload["tool_requirements"]
        ]
    if "submission_requirements" in payload:
        sr = payload["submission_requirements"]
        payload["submission_requirements"] = sr.model_dump() if hasattr(sr, "model_dump") else sr
    if "compensation" in payload:
        c = payload["compensation"]
        payload["compensation"] = c.model_dump() if hasattr(c, "model_dump") else c
    for field_name, value in payload.items():
        setattr(job, field_name, value)
    job.updated_at = datetime.now(timezone.utc)
    return job


async def _assign_from_invitation_or_application(db: AsyncSession, job: SideJob) -> None:
    inv = (
        await db.execute(
            select(SideJobInvitation).where(
                SideJobInvitation.side_job_id == job.id,
                SideJobInvitation.status == "accepted",
            )
        )
    ).scalar_one_or_none()
    if inv:
        job.assigned_student_id = inv.student_id
        return
    app = (
        await db.execute(
            select(SideJobApplication).where(
                SideJobApplication.side_job_id == job.id,
                SideJobApplication.status == "accepted",
            ).order_by(SideJobApplication.applied_at.asc())
        )
    ).scalars().first()
    if app:
        job.assigned_student_id = app.student_id


async def transition(
    db: AsyncSession,
    job: SideJob,
    new_status: str,
) -> SideJob:
    state.assert_transition(job.status, new_status)
    job.status = new_status
    job.updated_at = datetime.now(timezone.utc)
    if new_status == "IN_PROGRESS":
        await _assign_from_invitation_or_application(db, job)
    return job


async def respond_invitation(
    db: AsyncSession,
    job_id: str,
    student_id: str,
    accept: bool,
) -> SideJobInvitation:
    inv = (
        await db.execute(
            select(SideJobInvitation).where(
                SideJobInvitation.side_job_id == job_id,
                SideJobInvitation.student_id == student_id,
                SideJobInvitation.status == "pending",
            )
        )
    ).scalar_one_or_none()
    if not inv:
        raise HTTPException(404, "Приглашение не найдено или уже обработано")
    inv.status = "accepted" if accept else "declined"
    inv.responded_at = datetime.now(timezone.utc)
    if accept:
        await _attach_assignee(db, job_id, student_id)
    return inv


async def _attach_assignee(db: AsyncSession, job_id: str, student_id: str) -> None:
    existing = (
        await db.execute(
            select(SideJobAssignee).where(
                SideJobAssignee.side_job_id == job_id,
                SideJobAssignee.student_id == student_id,
            )
        )
    ).scalar_one_or_none()
    if existing:
        return
    db.add(SideJobAssignee(side_job_id=job_id, student_id=student_id))


async def get_job_or_404(db: AsyncSession, job_id: str) -> SideJob:
    job = (await db.execute(select(SideJob).where(SideJob.id == job_id))).scalar_one_or_none()
    if not job:
        raise HTTPException(404, "Задача не найдена")
    return job


async def has_pending_invite(db: AsyncSession, job_id: str, user_id: str) -> bool:
    row = (
        await db.execute(
            select(SideJobInvitation).where(
                SideJobInvitation.side_job_id == job_id,
                SideJobInvitation.student_id == user_id,
                SideJobInvitation.status == "pending",
            )
        )
    ).scalar_one_or_none()
    return row is not None


async def has_active_invite(db: AsyncSession, job_id: str, user_id: str) -> bool:
    row = (
        await db.execute(
            select(SideJobInvitation).where(
                SideJobInvitation.side_job_id == job_id,
                SideJobInvitation.student_id == user_id,
                SideJobInvitation.status.in_(["pending", "accepted"]),
            )
        )
    ).scalar_one_or_none()
    return row is not None


async def is_assignee(db: AsyncSession, job_id: str, user_id: str) -> bool:
    row = (
        await db.execute(
            select(SideJobAssignee).where(
                SideJobAssignee.side_job_id == job_id,
                SideJobAssignee.student_id == user_id,
                SideJobAssignee.left_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    return row is not None


def _is_visible_open_job(job: SideJob) -> bool:
    return job.mode in ("open", "broadcast") and job.status in ("PUBLISHED", "MATCHING")


def assert_participant(
    job: SideJob,
    user_id: str,
    is_admin: bool = False,
    invited: bool = False,
    assignee: bool = False,
) -> None:
    """Raise 403 if the user is not employer / participant / invitee / assignee / admin."""
    if is_admin or job.employer_id == user_id or invited or assignee:
        return
    if job.assigned_student_id == user_id:
        return
    if _is_visible_open_job(job):
        return
    raise HTTPException(403, "Доступ запрещён")


def assert_employer(job: SideJob, user_id: str, is_admin: bool = False) -> None:
    if job.employer_id != user_id and not is_admin:
        raise HTTPException(403, "Требуется доступ работодателя")
