"""Shop promo code service."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import select, update, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.shop import ShopPromoCode


async def validate_promo(
    db: AsyncSession, code: str, cart_total: int
) -> dict:
    """Validate promo code and calculate discount."""
    row = await db.execute(
        select(ShopPromoCode).where(ShopPromoCode.code == code.upper())
    )
    promo = row.scalar_one_or_none()
    if not promo:
        return {"valid": False, "message": "Промокод не найден"}
    error = _check_promo_validity(promo, cart_total)
    if error:
        return {"valid": False, "message": error}
    discount_amount = _calculate_discount(promo, cart_total)
    return {
        "valid": True,
        "discount_type": promo.discount_type,
        "discount_value": promo.discount_value,
        "discount_amount": discount_amount,
        "promo_id": promo.id,
    }


async def reserve_promo(db: AsyncSession, promo_id: int) -> bool:
    """Atomic check-and-increment: succeed only if max_uses not reached.

    Why: prevents race where concurrent checkouts all see used_count < max_uses.
    """
    result = await db.execute(
        update(ShopPromoCode)
        .where(
            ShopPromoCode.id == promo_id,
            ShopPromoCode.is_active.is_(True),
            or_(
                ShopPromoCode.max_uses.is_(None),
                ShopPromoCode.used_count < ShopPromoCode.max_uses,
            ),
        )
        .values(used_count=ShopPromoCode.used_count + 1)
    )
    return (result.rowcount or 0) > 0


def _check_promo_validity(promo: ShopPromoCode, cart_total: int) -> str | None:
    if not promo.is_active:
        return "Промокод неактивен"
    now = datetime.now(timezone.utc)
    if promo.valid_from and promo.valid_from.replace(tzinfo=timezone.utc) > now:
        return "Промокод ещё не активен"
    if promo.valid_until and promo.valid_until.replace(tzinfo=timezone.utc) < now:
        return "Промокод истёк"
    if promo.max_uses is not None and promo.used_count >= promo.max_uses:
        return "Промокод исчерпан"
    if cart_total < promo.min_order_amount:
        min_rub = promo.min_order_amount // 100
        return f"Минимальная сумма заказа: {min_rub} ₽"
    return None


def _calculate_discount(promo: ShopPromoCode, cart_total: int) -> int:
    if promo.discount_type == "percent":
        return min(cart_total, cart_total * promo.discount_value // 100)
    return min(cart_total, promo.discount_value)


async def apply_promo(db: AsyncSession, promo_id: int) -> None:
    """Increment used_count after order creation."""
    await db.execute(
        update(ShopPromoCode)
        .where(ShopPromoCode.id == promo_id)
        .values(used_count=ShopPromoCode.used_count + 1)
    )
    await db.commit()
