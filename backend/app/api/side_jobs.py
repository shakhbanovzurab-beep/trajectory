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
from app.schemas.side_job import (
    SideJobCreate, SideJobUpdate, SideJobOut, TransitionRequest,
    InvitationOut, RatingCreate, RatingOut,
)

router = APIRouter(prefix="/side-jobs", tags=["side-jobs"])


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
        stmt = stmt.where(
            (SideJob.assigned_student_id == user.id) | open_published
        )
    else:
        stmt = stmt.where(
            (SideJob.employer_id == user.id)
            | (SideJob.assigned_student_id == user.id)
            | open_published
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
    svc.assert_participant(job, user.id, getattr(user, "is_admin", False))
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
    return job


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
