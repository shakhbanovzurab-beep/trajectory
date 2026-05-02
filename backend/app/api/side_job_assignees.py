"""Side-job assignees — group composition (employer-managed)."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.side_job_assignment import SideJobAssignee
from app.models.user import User
from app.schemas.side_job import AssigneeAdd, AssigneeOut, AssigneeUpdate
from app.services import side_job_assignee_service as as_svc
from app.services import side_job_service as job_svc
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/side-jobs", tags=["side-job-assignees"])


@router.get("/{job_id}/assignees", response_model=list[AssigneeOut])
async def list_assignees(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SideJobAssignee]:
    job = await job_svc.get_job_or_404(db, job_id)
    invited = await job_svc.has_active_invite(db, job_id, user.id)
    assignee = await job_svc.is_assignee(db, job_id, user.id)
    job_svc.assert_participant(
        job, user.id, getattr(user, "is_admin", False), invited=invited, assignee=assignee
    )
    return await as_svc.list_members(db, job_id)


@router.post("/{job_id}/assignees", response_model=AssigneeOut, status_code=201)
async def add_assignee(
    job_id: str,
    body: AssigneeAdd,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobAssignee:
    job = await job_svc.get_job_or_404(db, job_id)
    job_svc.assert_employer(job, user.id, getattr(user, "is_admin", False))
    member = await as_svc.add_member(
        db,
        job_id=job_id,
        student_id=body.student_id,
        role=body.role,
        share_pct=body.share_pct,
    )
    await db.commit()
    await db.refresh(member)
    return member


@router.patch("/{job_id}/assignees/{student_id}", response_model=AssigneeOut)
async def update_assignee(
    job_id: str,
    student_id: str,
    body: AssigneeUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobAssignee:
    job = await job_svc.get_job_or_404(db, job_id)
    job_svc.assert_employer(job, user.id, getattr(user, "is_admin", False))
    member = await as_svc.update_member(
        db,
        job_id=job_id,
        student_id=student_id,
        role=body.role,
        share_pct=body.share_pct,
    )
    await db.commit()
    await db.refresh(member)
    return member


@router.delete("/{job_id}/assignees/{student_id}", status_code=204)
async def remove_assignee(
    job_id: str,
    student_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    job = await job_svc.get_job_or_404(db, job_id)
    job_svc.assert_employer(job, user.id, getattr(user, "is_admin", False))
    await as_svc.remove_member(db, job_id=job_id, student_id=student_id)
    await db.commit()
