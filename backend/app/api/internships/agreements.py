"""Agreement endpoints — list, retrieve, sign via НЭП handshake."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.internship import AgreementOut, HandshakeOut, HandshakeSignRequest
from app.services.auth_service import get_current_user
from app.services.internships import (
    agreement_service as ag_svc,
    application_service as app_svc,
    handshake_service as hs_svc,
)

router = APIRouter(prefix="/internships/agreements", tags=["internships"])


def _client_ip(request: Request) -> str | None:
    forwarded = request.headers.get("X-Forwarded-For")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else None


@router.get("/me", response_model=list[AgreementOut])
async def list_my_agreements(
    period_id: str | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[AgreementOut]:
    agreements = await ag_svc.list_for_user(db, user=user, period_id=period_id)
    return [AgreementOut.model_validate(a) for a in agreements]


@router.get("/{agreement_id}", response_model=AgreementOut)
async def get_agreement(
    agreement_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> AgreementOut:
    ag = await ag_svc.get_or_404(db, agreement_id)
    ag_svc.assert_visibility(ag, user)
    return AgreementOut.model_validate(ag)


@router.get("/{agreement_id}/handshakes", response_model=list[HandshakeOut])
async def list_handshakes(
    agreement_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[HandshakeOut]:
    ag = await ag_svc.get_or_404(db, agreement_id)
    ag_svc.assert_visibility(ag, user)
    rows = await ag_svc.get_handshakes(db, agreement_id)
    return [HandshakeOut.model_validate(r) for r in rows]


@router.post("/{agreement_id}/handshake/otp", status_code=204)
async def request_otp(
    agreement_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    ag = await ag_svc.get_or_404(db, agreement_id)
    ag_svc.assert_visibility(ag, user)
    await hs_svc.request_otp(ag, user)


@router.post("/{agreement_id}/handshake", response_model=HandshakeOut)
async def sign_handshake(
    agreement_id: str,
    body: HandshakeSignRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> HandshakeOut:
    ag = await ag_svc.get_or_404(db, agreement_id)
    ag_svc.assert_visibility(ag, user)
    party = hs_svc.party_for_user(ag, user)
    handshake = await hs_svc.sign(db, ag, party, user, body.otp_code, _client_ip(request))
    activated = await ag_svc.activate_when_both_signed(db, ag)
    if activated:
        await app_svc.auto_reject_other_pending(
            db,
            period_id=ag.period_id,
            student_id=ag.student_id,
            keep_application_id=ag.application_id,
        )
    await db.commit()
    await db.refresh(handshake)
    return HandshakeOut.model_validate(handshake)
