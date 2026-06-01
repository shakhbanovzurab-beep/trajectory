"""Escrow domain — hold/capture/refund/cancel against the wallet ledger.

Two-stage flow on top of T-Bank acquiring:
- `hold(...)` writes an EscrowTransaction(status=pending) and (if Т-Банк is
  configured) opens a two-stage Init. The webhook flips status to 'succeeded'
  on AUTHORIZED. Without T-Bank configured the transaction stays virtual —
  the wallet ledger reflects the hold in `WalletAccount.hold_balance`.
- `capture(...)` calls T-Bank Confirm and moves funds from employer hold
  to student balance. Each recipient gets its own EscrowTransaction.
- `refund(...)` cancels (or refunds) and returns funds to the employer.
"""

from __future__ import annotations

import hashlib
import logging
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.side_job import SideJob
from app.models.user import User
from app.models.wallet import EscrowTransaction
from app.services import payment_service, side_job_events, wallet_service

logger = logging.getLogger(__name__)


def _idempotency_key(job_id: str, op_type: str, suffix: str) -> str:
    payload = f"{job_id}:{op_type}:{suffix}".encode("utf-8")
    return hashlib.sha256(payload).hexdigest()[:64]


async def _next_version(db: AsyncSession, job_id: str, op_type: str) -> int:
    rows = await db.execute(
        select(EscrowTransaction).where(
            EscrowTransaction.side_job_id == job_id,
            EscrowTransaction.op_type == op_type,
        )
    )
    return len(list(rows.scalars())) + 1


def _ensure_positive(amount: Decimal, message: str) -> None:
    if amount <= 0:
        raise HTTPException(400, message)


async def _employer_email(db: AsyncSession, employer_id: str) -> str:
    user = await db.get(User, employer_id)
    return user.email if user else ""


async def _try_tbank_hold(
    db: AsyncSession, txn: EscrowTransaction, job: SideJob, amount: Decimal,
) -> None:
    """Best-effort Т-Банк Init in two-stage mode. Updates txn in-place."""
    if not payment_service.is_configured():
        logger.info("Escrow hold without T-Bank for job=%s amount=%s", job.id, amount)
        return
    redirect = "https://x-trajectory.ru/payment/result"
    webhook = "https://x-trajectory.ru/api/payments/webhook"
    payload = payment_service.build_init_payload(
        order_id=f"sj:{job.id}:hold:{txn.id}",
        amount_rub=float(amount),
        description=f"Бюджет подработки: {job.title[:60]}",
        customer_email=await _employer_email(db, job.employer_id),
        redirect_url=redirect,
        webhook_url=webhook,
        two_stage=True,
    )
    data = await payment_service.call_init(payload)
    if not data.get("Success"):
        txn.status = "failed"
        txn.details = {**(txn.details or {}), "error": data.get("Message", "Init failed")}
        return
    txn.t_bank_payment_id = str(data.get("PaymentId") or "")
    txn.details = {**(txn.details or {}), "PaymentURL": data.get("PaymentURL")}


async def hold(
    db: AsyncSession, *, job: SideJob, employer_id: str, amount: Decimal,
) -> EscrowTransaction:
    _ensure_positive(amount, "Сумма холда должна быть положительной")
    version = await _next_version(db, job.id, "hold")
    txn = EscrowTransaction(
        side_job_id=job.id,
        op_type="hold",
        amount=amount,
        currency=job.currency,
        from_user_id=employer_id,
        status="pending",
        idempotency_key=_idempotency_key(job.id, "hold", str(version)),
    )
    db.add(txn)
    await db.flush()
    await _try_tbank_hold(db, txn, job, amount)
    employer_wallet = await wallet_service.get_or_create_wallet(
        db, user_id=employer_id, kind="employer", currency=job.currency,
    )
    await wallet_service.add_to_hold(employer_wallet, amount)
    await side_job_events.emit(
        db,
        job=job,
        kind="escrow_held",
        user_ids=side_job_events.participants(job),
        title=f"Бюджет заблокирован · {job.title[:60]}",
        body=f"{amount} {job.currency} в холде до завершения работы",
    )
    return txn


async def _confirm_with_tbank(
    txn: EscrowTransaction, amount: Decimal,
) -> bool:
    if not payment_service.is_configured() or not txn.t_bank_payment_id:
        return True  # virtual — wallet ledger is authoritative without provider
    payload = payment_service.build_confirm_payload(txn.t_bank_payment_id, float(amount))
    data = await payment_service.call_confirm(payload)
    return bool(data.get("Success"))


async def _find_succeeded_hold(db: AsyncSession, job_id: str) -> EscrowTransaction | None:
    rows = await db.execute(
        select(EscrowTransaction).where(
            EscrowTransaction.side_job_id == job_id,
            EscrowTransaction.op_type == "hold",
            EscrowTransaction.status.in_(["pending", "succeeded"]),
        ).order_by(EscrowTransaction.created_at.desc())
    )
    return rows.scalars().first()


async def _capture_one(
    db: AsyncSession,
    job: SideJob,
    employer_wallet,
    student_id: str,
    amount: Decimal,
    hold_txn: EscrowTransaction | None,
) -> EscrowTransaction:
    student_wallet = await wallet_service.get_or_create_wallet(
        db, user_id=student_id, kind="student", currency=job.currency,
    )
    await wallet_service.release_hold_to_balance(employer_wallet, student_wallet, amount)
    version = await _next_version(db, job.id, "capture")
    txn = EscrowTransaction(
        side_job_id=job.id,
        op_type="capture",
        amount=amount,
        currency=job.currency,
        from_user_id=job.employer_id,
        to_user_id=student_id,
        status="pending",
        idempotency_key=_idempotency_key(job.id, f"capture:{student_id}", str(version)),
    )
    if hold_txn:
        txn.t_bank_payment_id = hold_txn.t_bank_payment_id
    db.add(txn)
    ok = await _confirm_with_tbank(txn, amount) if hold_txn else True
    txn.status = "succeeded" if ok else "failed"
    return txn


async def capture(
    db: AsyncSession, *, job: SideJob, recipients: list[tuple[str, Decimal]],
) -> list[EscrowTransaction]:
    if not recipients:
        raise HTTPException(400, "Нет получателей для capture")
    employer_wallet = await wallet_service.get_or_create_wallet(
        db, user_id=job.employer_id, kind="employer", currency=job.currency,
    )
    hold_txn = await _find_succeeded_hold(db, job.id)
    txns: list[EscrowTransaction] = []
    for student_id, amount in recipients:
        _ensure_positive(amount, "Сумма выплаты должна быть положительной")
        txns.append(await _capture_one(db, job, employer_wallet, student_id, amount, hold_txn))
    paid_to = [s for s, _ in recipients]
    await side_job_events.emit(
        db,
        job=job,
        kind="payout_done",
        user_ids=paid_to,
        title=f"Выплата проведена · {job.title[:60]}",
        body=f"{sum(a for _, a in recipients)} {job.currency}",
    )
    return txns


async def _cancel_with_tbank(txn: EscrowTransaction, amount: Decimal) -> bool:
    if not payment_service.is_configured() or not txn.t_bank_payment_id:
        return True
    payload = payment_service.build_cancel_payload(txn.t_bank_payment_id, float(amount))
    data = await payment_service.call_cancel(payload)
    return bool(data.get("Success"))


async def refund(
    db: AsyncSession, *, job: SideJob, amount: Decimal,
) -> EscrowTransaction:
    _ensure_positive(amount, "Сумма возврата должна быть положительной")
    employer_wallet = await wallet_service.get_or_create_wallet(
        db, user_id=job.employer_id, kind="employer", currency=job.currency,
    )
    await wallet_service.refund_hold(employer_wallet, amount)
    version = await _next_version(db, job.id, "refund")
    hold_txn = await _find_succeeded_hold(db, job.id)
    txn = EscrowTransaction(
        side_job_id=job.id,
        op_type="refund",
        amount=amount,
        currency=job.currency,
        from_user_id=job.employer_id,
        status="pending",
        idempotency_key=_idempotency_key(job.id, "refund", str(version)),
    )
    if hold_txn:
        txn.t_bank_payment_id = hold_txn.t_bank_payment_id
    db.add(txn)
    ok = await _cancel_with_tbank(txn, amount)
    txn.status = "succeeded" if ok else "failed"
    return txn


PLATFORM_FEE_PCT = Decimal("0.02")


async def _record_fee(
    db: AsyncSession, job: SideJob, fee: Decimal,
) -> EscrowTransaction:
    version = await _next_version(db, job.id, "fee")
    txn = EscrowTransaction(
        side_job_id=job.id,
        op_type="fee",
        amount=fee,
        currency=job.currency,
        from_user_id=job.employer_id,
        status="succeeded",
        idempotency_key=_idempotency_key(job.id, "fee", str(version)),
    )
    db.add(txn)
    return txn


def _net_amount(amount: Decimal) -> tuple[Decimal, Decimal]:
    """Return (student_payout, platform_fee) from a gross amount."""
    fee = (amount * PLATFORM_FEE_PCT).quantize(Decimal("0.01"))
    return amount - fee, fee


async def settle_with_fee(
    db: AsyncSession, *, job: SideJob, recipients: list[tuple[str, Decimal]],
) -> tuple[list[EscrowTransaction], Decimal]:
    """Capture with a 2% platform fee deducted from each recipient's gross.

    Returns (capture_txns, total_fee). Used when the employer accepts the
    work — student receives 98%, platform retains 2%.
    """
    if not recipients:
        raise HTTPException(400, "Нет получателей для выплаты")
    employer_wallet = await wallet_service.get_or_create_wallet(
        db, user_id=job.employer_id, kind="employer", currency=job.currency,
    )
    hold_txn = await _find_succeeded_hold(db, job.id)
    txns: list[EscrowTransaction] = []
    total_fee = Decimal("0")
    for student_id, gross in recipients:
        _ensure_positive(gross, "Сумма выплаты должна быть положительной")
        net, fee = _net_amount(gross)
        txns.append(await _capture_one(db, job, employer_wallet, student_id, net, hold_txn))
        if fee > 0:
            await _record_fee(db, job, fee)
            total_fee += fee
    paid_to = [s for s, _ in recipients]
    await side_job_events.emit(
        db,
        job=job,
        kind="payout_done",
        user_ids=paid_to,
        title=f"Выплата проведена · {job.title[:60]}",
        body=f"Получено {sum(net for net, _ in (_net_amount(g) for _, g in recipients))} {job.currency} (платформа {total_fee})",
    )
    return txns, total_fee


async def latest_hold_payment_url(db: AsyncSession, job_id: str) -> str | None:
    """T-Bank PaymentURL of the active hold, if the employer still needs to pay."""
    txn = await _find_succeeded_hold(db, job_id)
    if txn and txn.status == "pending" and txn.details:
        return txn.details.get("PaymentURL")
    return None


async def list_for_job(db: AsyncSession, job_id: str) -> list[EscrowTransaction]:
    rows = await db.execute(
        select(EscrowTransaction)
        .where(EscrowTransaction.side_job_id == job_id)
        .order_by(EscrowTransaction.created_at.asc())
    )
    return list(rows.scalars())


async def mark_authorized(
    db: AsyncSession, *, t_bank_payment_id: str,
) -> EscrowTransaction | None:
    """Webhook handler: mark a hold txn as succeeded when T-Bank reports AUTHORIZED."""
    txn = (await db.execute(
        select(EscrowTransaction).where(
            EscrowTransaction.t_bank_payment_id == t_bank_payment_id,
            EscrowTransaction.op_type == "hold",
        )
    )).scalar_one_or_none()
    if txn and txn.status == "pending":
        txn.status = "succeeded"
    return txn
