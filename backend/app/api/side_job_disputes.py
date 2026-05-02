"""Side-job disputes — file (participant) and list."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.side_job_dispute import SideJobDispute
from app.models.user import User
from app.schemas.side_job import DisputeCreate, DisputeOut
from app.services import side_job_dispute_service as disp_svc
from app.services import side_job_service as job_svc
from app.services.auth_service import get_current_user
from app.utils.rate_limit import limiter

router = APIRouter(prefix="/side-jobs", tags=["side-job-disputes"])


@router.post("/{job_id}/disputes", response_model=DisputeOut, status_code=201)
@limiter.limit("5/hour")
async def file_dispute(
    request: Request,
    job_id: str,
    body: DisputeCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobDispute:
    job = await job_svc.get_job_or_404(db, job_id)
    dispute = await disp_svc.file_dispute(
        db,
        job=job,
        initiator_id=user.id,
        category=body.category,
        description=body.description,
        evidence_attachments=body.evidence_attachments,
    )
    await db.commit()
    await db.refresh(dispute)
    return dispute


@router.get("/{job_id}/disputes", response_model=list[DisputeOut])
async def list_disputes(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SideJobDispute]:
    job = await job_svc.get_job_or_404(db, job_id)
    invited = await job_svc.has_active_invite(db, job_id, user.id)
    assignee = await job_svc.is_assignee(db, job_id, user.id)
    job_svc.assert_participant(
        job, user.id, getattr(user, "is_admin", False), invited=invited, assignee=assignee
    )
    return await disp_svc.list_for_job(db, job_id)
