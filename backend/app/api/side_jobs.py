"""Side-jobs CRUD, lifecycle transitions, invitations and ratings."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.side_job import SideJob, SideJobInvitation
from app.models.user import User
from app.services.auth_service import get_current_user
from app.services import side_job_service as svc
from app.services import side_job_rating_service as rating_svc
from app.services.email_service import send_side_job_invitation
from app.schemas.side_job import (
    SideJobCreate, SideJobUpdate, SideJobOut, TransitionRequest,
    InvitationOut, RatingCreate, RatingOut, BulkActionRequest,
)

router = APIRouter(prefix="/side-jobs", tags=["side-jobs"])


def _pending_inv_sq(user_id: str):
    return (
        select(SideJobInvitation.side_job_id)
        .where(
            SideJobInvitation.student_id == user_id,
            SideJobInvitation.status == "pending",
        )
        .scalar_subquery()
    )


async def _notify_named_invite(db: AsyncSession, job: SideJob, employer: User) -> None:
    if job.addressing_mode != "named":
        return
    inv = (await db.execute(
        select(SideJobInvitation).where(
            SideJobInvitation.side_job_id == job.id,
            SideJobInvitation.status == "pending",
        )
    )).scalar_one_or_none()
    if not inv:
        return
    student = await db.get(User, inv.student_id)
    if student:
        send_side_job_invitation(student.email, student.name, employer.name, job.title, job.id)


@router.get("", response_model=list[SideJobOut])
async def list_jobs(
    role: str = Query("all", pattern="^(all|employer|student)$"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SideJob]:
    open_published = (SideJob.addressing_mode == "open") & (SideJob.status == "PUBLISHED")
    stmt = select(SideJob)
    if role == "employer":
        stmt = stmt.where(SideJob.employer_id == user.id)
    elif role == "student":
        invited = _pending_inv_sq(user.id)
        stmt = stmt.where(
            (SideJob.assigned_student_id == user.id)
            | open_published
            | SideJob.id.in_(invited)
        )
    else:
        invited = _pending_inv_sq(user.id)
        stmt = stmt.where(
            (SideJob.employer_id == user.id)
            | (SideJob.assigned_student_id == user.id)
            | open_published
            | SideJob.id.in_(invited)
        )
    rows = await db.execute(stmt.order_by(SideJob.created_at.desc()))
    return list(rows.scalars())


@router.post("", response_model=SideJobOut, status_code=201)
async def create_job(
    body: SideJobCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJob:
    job = await svc.create_side_job(db, user.id, body)
    await db.commit()
    await db.refresh(job)
    return job


@router.get("/{job_id}", response_model=SideJobOut)
async def get_job(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJob:
    job = await svc.get_job_or_404(db, job_id)
    invited = await svc.has_pending_invite(db, job_id, user.id)
    svc.assert_participant(job, user.id, getattr(user, "is_admin", False), invited=invited)
    return job


@router.patch("/{job_id}", response_model=SideJobOut)
async def update_job(
    job_id: str,
    body: SideJobUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJob:
    job = await svc.get_job_or_404(db, job_id)
    svc.assert_employer(job, user.id, getattr(user, "is_admin", False))
    await svc.update_side_job(db, job, body)
    await db.commit()
    await db.refresh(job)
    return job


@router.post("/{job_id}/transition", response_model=SideJobOut)
async def do_transition(
    job_id: str,
    body: TransitionRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJob:
    job = await svc.get_job_or_404(db, job_id)
    svc.assert_participant(job, user.id, getattr(user, "is_admin", False))
    await svc.transition(db, job, body.new_status, user.id)
    await db.commit()
    await db.refresh(job)
    if body.new_status == "PUBLISHED":
        await _notify_named_invite(db, job, user)
    return job


@router.delete("/{job_id}", status_code=204)
async def delete_job(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    job = await svc.get_job_or_404(db, job_id)
    svc.assert_employer(job, user.id, getattr(user, "is_admin", False))
    if job.status != "DRAFT":
        raise HTTPException(400, "Only DRAFT jobs can be deleted")
    await db.delete(job)
    await db.commit()


@router.post("/bulk", response_model=dict)
async def bulk_action(
    body: BulkActionRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    processed, errors = 0, []
    published_jobs: list[SideJob] = []
    for job_id in body.ids:
        try:
            job = await svc.get_job_or_404(db, job_id)
            svc.assert_employer(job, user.id)
            if body.action == "delete":
                if job.status != "DRAFT":
                    errors.append(f"{job_id}: only DRAFT can be deleted")
                    continue
                await db.delete(job)
            elif body.action in ("cancel", "publish"):
                new_status = "CANCELLED" if body.action == "cancel" else "PUBLISHED"
                await svc.transition(db, job, new_status, user.id)
                if body.action == "publish":
                    published_jobs.append(job)
            processed += 1
        except HTTPException as exc:
            errors.append(f"{job_id}: {exc.detail}")
    await db.commit()
    for j in published_jobs:
        await _notify_named_invite(db, j, user)
    return {"processed": processed, "errors": errors}


@router.get("/{job_id}/invitations", response_model=list[InvitationOut])
async def get_invitations(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SideJobInvitation]:
    job = await svc.get_job_or_404(db, job_id)
    svc.assert_employer(job, user.id, getattr(user, "is_admin", False))
    rows = await db.execute(
        select(SideJobInvitation).where(SideJobInvitation.side_job_id == job_id)
    )
    return list(rows.scalars())


@router.post("/{job_id}/invitations/respond", response_model=InvitationOut)
async def respond_to_invitation(
    job_id: str,
    accept: bool = Query(...),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobInvitation:
    inv = await svc.respond_invitation(db, job_id, user.id, accept)
    await db.commit()
    await db.refresh(inv)
    return inv


@router.get("/{job_id}/invitations/mine", response_model=InvitationOut | None)
async def my_invitation(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobInvitation | None:
    row = (await db.execute(
        select(SideJobInvitation).where(
            SideJobInvitation.side_job_id == job_id,
            SideJobInvitation.student_id == user.id,
        )
    )).scalar_one_or_none()
    return row


@router.post("/{job_id}/ratings", response_model=RatingOut, status_code=201)
async def rate_job(
    job_id: str,
    body: RatingCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> object:
    job = await svc.get_job_or_404(db, job_id)
    if body.ratee_id == user.id:
        raise HTTPException(400, "Cannot rate yourself")
    rating = await rating_svc.submit_rating(db, job, user.id, body)
    await db.commit()
    await db.refresh(rating)
    return rating


@router.get("/{job_id}/ratings", response_model=list[RatingOut])
async def get_job_ratings(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[object]:
    job = await svc.get_job_or_404(db, job_id)
    svc.assert_participant(job, user.id, getattr(user, "is_admin", False))
    return await rating_svc.get_ratings(db, job_id)
