"""Side-job applications — student intent to participate in open / broadcast jobs."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.side_job_assignment import SideJobApplication
from app.models.user import User
from app.schemas.side_job import ApplicationCreate, ApplicationOut, ApplicationReview
from app.services import side_job_application_service as app_svc
from app.services import side_job_service as job_svc
from app.services.auth_service import get_current_user
from app.utils.rate_limit import limiter

router = APIRouter(prefix="/side-jobs", tags=["side-job-applications"])


def _client_ip(request: Request) -> str | None:
    if request.client:
        return request.client.host
    return None


@router.post(
    "/{job_id}/applications", response_model=ApplicationOut, status_code=201
)
@limiter.limit("10/minute")
async def apply_to_job(
    request: Request,
    job_id: str,
    body: ApplicationCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobApplication:
    job = await job_svc.get_job_or_404(db, job_id)
    fingerprint = request.headers.get("x-device-fingerprint")
    user_agent = request.headers.get("user-agent")
    app = await app_svc.apply(
        db,
        job=job,
        student_id=user.id,
        cover_note=body.cover_note,
        ip=_client_ip(request),
        user_agent=user_agent,
        fingerprint=fingerprint,
    )
    await db.commit()
    await db.refresh(app)
    return app


@router.get("/{job_id}/applications", response_model=list[ApplicationOut])
async def list_applications(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SideJobApplication]:
    job = await job_svc.get_job_or_404(db, job_id)
    job_svc.assert_employer(job, user.id, getattr(user, "is_admin", False))
    return await app_svc.list_for_job(db, job_id)


@router.get("/{job_id}/applications/mine", response_model=ApplicationOut | None)
async def my_application(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobApplication | None:
    await job_svc.get_job_or_404(db, job_id)
    return await app_svc.my_application(db, job_id, user.id)


@router.delete("/{job_id}/applications/mine", response_model=ApplicationOut)
async def withdraw_my_application(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobApplication:
    await job_svc.get_job_or_404(db, job_id)
    app = await app_svc.withdraw(db, job_id=job_id, student_id=user.id)
    await db.commit()
    await db.refresh(app)
    return app


@router.post(
    "/{job_id}/applications/{app_id}/review",
    response_model=ApplicationOut,
)
async def review_application(
    job_id: str,
    app_id: int,
    body: ApplicationReview,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobApplication:
    job = await job_svc.get_job_or_404(db, job_id)
    job_svc.assert_employer(job, user.id, getattr(user, "is_admin", False))
    app = await app_svc.review(db, app_id=app_id, action=body.action)
    await db.commit()
    await db.refresh(app)
    return app
