"""Side-job lifecycle service — state machine + invitation management."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.side_job import SideJob, SideJobInvitation
from app.schemas.side_job import SideJobCreate, SideJobUpdate

# Allowed transitions: current_status -> set of valid next statuses
TRANSITIONS: dict[str, set[str]] = {
    "DRAFT": {"PUBLISHED", "CANCELLED"},
    "PUBLISHED": {"ASSIGNED", "DECLINED", "CANCELLED"},
    "ASSIGNED": {"IN_PROGRESS", "CANCELLED"},
    "IN_PROGRESS": {"IN_REVIEW", "ON_HOLD", "CANCELLED"},
    "IN_REVIEW": {"ACCEPTED", "IN_PROGRESS", "DISPUTED"},
    "ON_HOLD": {"IN_PROGRESS", "CANCELLED"},
    "ACCEPTED": {"CLOSED"},
    "DISPUTED": {"IN_PROGRESS", "ESCALATED", "CANCELLED"},
    "ESCALATED": {"CLOSED", "CANCELLED"},
    "DECLINED": set(),
    "CLOSED": set(),
    "CANCELLED": set(),
}

TERMINAL_STATUSES = {"CLOSED", "CANCELLED", "DECLINED"}


async def create_side_job(
    db: AsyncSession,
    employer_id: str,
    data: SideJobCreate,
) -> SideJob:
    mode = "named" if data.student_id else "open"
    job = SideJob(
        id=str(uuid.uuid4()),
        employer_id=employer_id,
        title=data.title,
        description=data.description,
        addressing_mode=mode,
        documentation_section=data.documentation_section,
        tool_requirements=[r.model_dump() for r in data.tool_requirements],
        deadline=data.deadline,
        compensation=data.compensation.model_dump(),
        status="DRAFT",
    )
    db.add(job)
    if data.student_id:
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
        raise HTTPException(400, "Cannot edit a job that is already in progress")
    for field, val in data.model_dump(exclude_none=True).items():
        if field == "tool_requirements":
            setattr(job, field, [r if isinstance(r, dict) else r.model_dump() for r in val])
        elif field == "compensation":
            setattr(job, field, val if isinstance(val, dict) else val.model_dump())
        else:
            setattr(job, field, val)
    job.updated_at = datetime.now(timezone.utc)
    return job


async def transition(
    db: AsyncSession,
    job: SideJob,
    new_status: str,
    actor_id: str,
) -> SideJob:
    allowed = TRANSITIONS.get(job.status, set())
    if new_status not in allowed:
        raise HTTPException(
            400,
            f"Transition {job.status} → {new_status} is not allowed",
        )
    job.status = new_status
    job.updated_at = datetime.now(timezone.utc)
    if new_status == "ASSIGNED":
        await _assign_from_invitation(db, job)
    return job


async def _assign_from_invitation(db: AsyncSession, job: SideJob) -> None:
    inv = (await db.execute(
        select(SideJobInvitation)
        .where(
            SideJobInvitation.side_job_id == job.id,
            SideJobInvitation.status == "accepted",
        )
    )).scalar_one_or_none()
    if inv:
        job.assigned_student_id = inv.student_id


async def respond_invitation(
    db: AsyncSession,
    job_id: str,
    student_id: str,
    accept: bool,
) -> SideJobInvitation:
    inv = (await db.execute(
        select(SideJobInvitation).where(
            SideJobInvitation.side_job_id == job_id,
            SideJobInvitation.student_id == student_id,
            SideJobInvitation.status == "pending",
        )
    )).scalar_one_or_none()
    if not inv:
        raise HTTPException(404, "Invitation not found or already responded")
    inv.status = "accepted" if accept else "declined"
    inv.responded_at = datetime.now(timezone.utc)

    job = (await db.execute(
        select(SideJob).where(SideJob.id == job_id)
    )).scalar_one_or_none()
    if job and accept:
        job.assigned_student_id = student_id
        job.updated_at = datetime.now(timezone.utc)
        if job.status == "PUBLISHED":
            job.status = "ASSIGNED"
    return inv


async def get_job_or_404(db: AsyncSession, job_id: str) -> SideJob:
    job = (await db.execute(
        select(SideJob).where(SideJob.id == job_id)
    )).scalar_one_or_none()
    if not job:
        raise HTTPException(404, "Side job not found")
    return job


async def has_pending_invite(db: AsyncSession, job_id: str, user_id: str) -> bool:
    row = (await db.execute(
        select(SideJobInvitation).where(
            SideJobInvitation.side_job_id == job_id,
            SideJobInvitation.student_id == user_id,
            SideJobInvitation.status == "pending",
        )
    )).scalar_one_or_none()
    return row is not None


async def has_active_invite(db: AsyncSession, job_id: str, user_id: str) -> bool:
    row = (await db.execute(
        select(SideJobInvitation).where(
            SideJobInvitation.side_job_id == job_id,
            SideJobInvitation.student_id == user_id,
            SideJobInvitation.status.in_(["pending", "accepted"]),
        )
    )).scalar_one_or_none()
    return row is not None


def assert_participant(
    job: SideJob,
    user_id: str,
    is_admin: bool = False,
    invited: bool = False,
) -> None:
    """Raise 403 if user is not employer, participant, invitee, or admin."""
    if is_admin or job.employer_id == user_id or invited:
        return
    if job.addressing_mode == "open" and job.status == "PUBLISHED":
        return
    if job.assigned_student_id == user_id:
        return
    raise HTTPException(403, "Access denied")


def assert_employer(job: SideJob, user_id: str, is_admin: bool = False) -> None:
    if job.employer_id != user_id and not is_admin:
        raise HTTPException(403, "Employer access required")
