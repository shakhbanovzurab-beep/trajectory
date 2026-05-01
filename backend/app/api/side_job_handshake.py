"""НЭП digital signature endpoints per ФЗ-63 ст. 5 ч. 3."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.services.auth_service import get_current_user
from app.services import side_job_service as job_svc
from app.services import side_job_handshake_service as hs_svc
from app.schemas.side_job import HandshakeOut, HandshakeSignRequest

router = APIRouter(prefix="/side-jobs", tags=["side-job-handshake"])


def _client_ip(request: Request) -> str | None:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else None


@router.post("/{job_id}/handshake/otp", status_code=204)
async def request_otp(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    job = await job_svc.get_job_or_404(db, job_id)
    job_svc.assert_participant(job, user.id, getattr(user, "is_admin", False))
    await hs_svc.request_otp(job, user)


@router.post("/{job_id}/handshake", response_model=HandshakeOut)
async def accept_handshake(
    job_id: str,
    body: HandshakeSignRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> object:
    job = await job_svc.get_job_or_404(db, job_id)
    job_svc.assert_participant(job, user.id, getattr(user, "is_admin", False))
    party = "employer" if job.employer_id == user.id else "student"
    hs = await hs_svc.sign(db, job, party, user, body.otp_code, _client_ip(request))
    await db.commit()
    await db.refresh(hs)
    return hs


@router.get("/{job_id}/handshakes", response_model=list[HandshakeOut])
async def list_handshakes(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[object]:
    job = await job_svc.get_job_or_404(db, job_id)
    job_svc.assert_participant(job, user.id, getattr(user, "is_admin", False))
    return await hs_svc.get_handshakes(db, job_id)
