"""Escrow domain — hold/capture/refund/cancel against the wallet ledger.

In Phase 1 the actual Т-Банк acquiring call is stubbed (status='pending');
Phase 3 wires `payment_service.build_hold_payload` + webhook confirmation so
EscrowTransaction.status flips to 'succeeded'/'failed' from real provider events.
"""

from __future__ import annotations

import hashlib
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.side_job import SideJob
from app.models.wallet import EscrowTransaction
from app.services import wallet_service


def _idempotency_key(job_id: str, op_type: str, version: int) -> str:
    payload = f"{job_id}:{op_type}:{version}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()[:64]


async def _next_version(db: AsyncSession, job_id: str, op_type: str) -> int:
    rows = await db.execute(
        select(EscrowTransaction).where(
            EscrowTransaction.side_job_id == job_id,
            EscrowTransaction.op_type == op_type,
        )
    )
    return len(list(rows.scalars())) + 1


async def hold(
    db: AsyncSession,
    *,
    job: SideJob,
    employer_id: str,
    amount: Decimal,
) -> EscrowTransaction:
    if amount <= 0:
        raise HTTPException(400, "Сумма холда должна быть положительной")
    version = await _next_version(db, job.id, "hold")
    txn = EscrowTransaction(
        side_job_id=job.id,
        op_type="hold",
        amount=amount,
        currency=job.currency,
        from_user_id=employer_id,
        status="pending",
        idempotency_key=_idempotency_key(job.id, "hold", version),
    )
    db.add(txn)
    employer_wallet = await wallet_service.get_or_create_wallet(
        db, user_id=employer_id, kind="employer", currency=job.currency
    )
    await wallet_service.add_to_hold(employer_wallet, amount)
    return txn


async def capture(
    db: AsyncSession,
    *,
    job: SideJob,
    recipients: list[tuple[str, Decimal]],
) -> list[EscrowTransaction]:
    if not recipients:
        raise HTTPException(400, "Нет получателей для capture")
    employer_wallet = await wallet_service.get_or_create_wallet(
        db, user_id=job.employer_id, kind="employer", currency=job.currency
    )
    txns: list[EscrowTransaction] = []
    for student_id, amount in recipients:
        txns.append(
            await _capture_one(db, job, employer_wallet, student_id, amount)
        )
    return txns


async def _capture_one(
    db: AsyncSession,
    job: SideJob,
    employer_wallet,
    student_id: str,
    amount: Decimal,
) -> EscrowTransaction:
    version = await _next_version(db, job.id, "capture")
    student_wallet = await wallet_service.get_or_create_wallet(
        db, user_id=student_id, kind="student", currency=job.currency
    )
    await wallet_service.release_hold_to_balance(employer_wallet, student_wallet, amount)
    txn = EscrowTransaction(
        side_job_id=job.id,
        op_type="capture",
        amount=amount,
        currency=job.currency,
        from_user_id=job.employer_id,
        to_user_id=student_id,
        status="succeeded",
        idempotency_key=_idempotency_key(job.id, f"capture:{student_id}", version),
    )
    db.add(txn)
    return txn


async def refund(
    db: AsyncSession,
    *,
    job: SideJob,
    amount: Decimal,
) -> EscrowTransaction:
    if amount <= 0:
        raise HTTPException(400, "Сумма возврата должна быть положительной")
    employer_wallet = await wallet_service.get_or_create_wallet(
        db, user_id=job.employer_id, kind="employer", currency=job.currency
    )
    await wallet_service.refund_hold(employer_wallet, amount)
    version = await _next_version(db, job.id, "refund")
    txn = EscrowTransaction(
        side_job_id=job.id,
        op_type="refund",
        amount=amount,
        currency=job.currency,
        from_user_id=job.employer_id,
        status="succeeded",
        idempotency_key=_idempotency_key(job.id, "refund", version),
    )
    db.add(txn)
    return txn


async def list_for_job(db: AsyncSession, job_id: str) -> list[EscrowTransaction]:
    rows = await db.execute(
        select(EscrowTransaction)
        .where(EscrowTransaction.side_job_id == job_id)
        .order_by(EscrowTransaction.created_at.asc())
    )
    return list(rows.scalars())
