"""Wallet endpoints — list user's wallets and escrow transactions for a job."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.side_job import EscrowTransactionOut, WalletOut
from app.services import escrow_service
from app.services import side_job_service as job_svc
from app.services import wallet_service
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/wallet", tags=["wallet"])


@router.get("", response_model=list[WalletOut])
async def my_wallets(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[object]:
    return await wallet_service.list_user_wallets(db, user.id)


@router.get("/jobs/{job_id}/transactions", response_model=list[EscrowTransactionOut])
async def job_transactions(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[object]:
    job = await job_svc.get_job_or_404(db, job_id)
    invited = await job_svc.has_active_invite(db, job_id, user.id)
    assignee = await job_svc.is_assignee(db, job_id, user.id)
    job_svc.assert_participant(
        job, user.id, getattr(user, "is_admin", False), invited=invited, assignee=assignee
    )
    return await escrow_service.list_for_job(db, job_id)
