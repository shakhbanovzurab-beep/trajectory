"""Wallet service — get-or-create accounts and balance helpers."""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.wallet import WalletAccount


async def get_or_create_wallet(
    db: AsyncSession,
    *,
    user_id: str,
    kind: str,
    currency: str = "RUB",
) -> WalletAccount:
    wallet = (
        await db.execute(
            select(WalletAccount).where(
                WalletAccount.user_id == user_id,
                WalletAccount.kind == kind,
                WalletAccount.currency == currency,
            )
        )
    ).scalar_one_or_none()
    if wallet:
        return wallet
    wallet = WalletAccount(user_id=user_id, kind=kind, currency=currency)
    db.add(wallet)
    await db.flush()
    return wallet


async def list_user_wallets(db: AsyncSession, user_id: str) -> list[WalletAccount]:
    rows = await db.execute(
        select(WalletAccount).where(WalletAccount.user_id == user_id)
    )
    return list(rows.scalars())


def _ensure_positive(amount: Decimal) -> None:
    if amount <= 0:
        raise HTTPException(400, "Сумма должна быть положительной")


async def add_to_hold(wallet: WalletAccount, amount: Decimal) -> None:
    _ensure_positive(amount)
    wallet.hold_balance = (wallet.hold_balance or Decimal("0")) + amount
    wallet.updated_at = datetime.now(timezone.utc)


async def release_hold_to_balance(
    src: WalletAccount,
    dst: WalletAccount,
    amount: Decimal,
) -> None:
    """Move funds from src.hold_balance to dst.balance (capture step)."""
    _ensure_positive(amount)
    if (src.hold_balance or Decimal("0")) < amount:
        raise HTTPException(400, "Недостаточно средств на холде")
    src.hold_balance -= amount
    dst.balance = (dst.balance or Decimal("0")) + amount
    now = datetime.now(timezone.utc)
    src.updated_at = now
    dst.updated_at = now


async def refund_hold(wallet: WalletAccount, amount: Decimal) -> None:
    _ensure_positive(amount)
    if (wallet.hold_balance or Decimal("0")) < amount:
        raise HTTPException(400, "Недостаточно средств на холде для возврата")
    wallet.hold_balance -= amount
    wallet.updated_at = datetime.now(timezone.utc)
