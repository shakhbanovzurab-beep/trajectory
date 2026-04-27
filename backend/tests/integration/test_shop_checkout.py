"""Shop checkout + stock safety.

The race test is the one we keep as a regression guard for the SELECT
FOR UPDATE fix: without it, 50 parallel reservations for 10 units would
oversell. Covers the auxiliary invariants too (digital products never
touch stock, cancel returns stock, webhook replay is idempotent).
"""

from __future__ import annotations

import asyncio
import uuid

import pytest
from sqlalchemy import select

from app.database import async_session
from app.models.shop import ShopCartItem
from app.services.shop_cart_service import add_to_cart
from app.services.shop_order_service import (
    _ensure_cart_stock,
    cancel_order,
    create_order_from_cart,
    mark_order_paid,
)
from tests.factories import make_product, make_user

pytestmark = pytest.mark.asyncio


async def test_checkout_happy_path_reserves_stock(db):
    user = await make_user(db)
    product = await make_product(db, stock=5, price=100)
    await add_to_cart(db, user.id, product.id, quantity=2)

    order = await create_order_from_cart(db, user.id, shipping_method="digital")
    assert order is not None
    assert order["status"] == "pending"
    assert order["payment_status"] == "pending"

    await db.refresh(product)
    assert product.stock_quantity == 3  # 5 - 2 reserved


async def test_concurrent_checkout_race_does_not_oversell(db):
    """Fifty parallel one-unit reservations on stock=10 must yield exactly
    ten orders, not eleven. This would have failed on the pre-fix code.
    """
    product = await make_product(db, stock=10, price=100)

    async def _try_reserve() -> str:
        async with async_session() as session:
            try:
                await _ensure_cart_stock(
                    session, [{"product_id": product.id, "quantity": 1}],
                )
                await session.commit()
                return "ok"
            except Exception:
                await session.rollback()
                return "fail"

    results = await asyncio.gather(*[_try_reserve() for _ in range(50)])
    successes = sum(1 for r in results if r == "ok")
    assert successes == 10, f"expected 10 successful reservations, got {successes}"

    await db.refresh(product)
    assert product.stock_quantity == 0


async def test_cancel_pending_order_restores_stock(db):
    user = await make_user(db)
    product = await make_product(db, stock=5, price=100)
    await add_to_cart(db, user.id, product.id, quantity=3)
    order = await create_order_from_cart(db, user.id, shipping_method="digital")

    await db.refresh(product)
    assert product.stock_quantity == 2

    cancelled = await cancel_order(db, user.id, order["id"])
    assert cancelled is not None
    assert cancelled["status"] == "cancelled"

    await db.refresh(product)
    assert product.stock_quantity == 5


async def test_digital_product_does_not_touch_stock(db):
    user = await make_user(db)
    # Digital product with stock_quantity=0 must still be orderable.
    product = await make_product(db, stock=0, product_type="digital", price=100)
    await add_to_cart(db, user.id, product.id, quantity=1)

    order = await create_order_from_cart(db, user.id, shipping_method="digital")
    assert order is not None

    await db.refresh(product)
    assert product.stock_quantity == 0  # unchanged


async def test_payment_webhook_is_idempotent_on_replay(db):
    user = await make_user(db)
    product = await make_product(db, stock=5, price=100)
    await add_to_cart(db, user.id, product.id, quantity=1)
    order = await create_order_from_cart(db, user.id, shipping_method="digital")

    stock_before = product.stock_quantity
    purchase_before = product.purchase_count

    payment_id = f"pay-{uuid.uuid4().hex[:8]}"
    await mark_order_paid(db, order["id"], payment_id)
    await mark_order_paid(db, order["id"], payment_id)  # replay

    await db.refresh(product)
    # Stock already decremented at reservation — webhook must not double-count.
    assert product.stock_quantity == stock_before
    # Purchase count advanced exactly once.
    assert product.purchase_count == purchase_before + 1


async def test_out_of_stock_checkout_raises(db):
    user = await make_user(db)
    product = await make_product(db, stock=1, price=100)
    await add_to_cart(db, user.id, product.id, quantity=5)

    from fastapi import HTTPException

    with pytest.raises(HTTPException) as excinfo:
        await create_order_from_cart(db, user.id, shipping_method="digital")
    assert excinfo.value.status_code == 400

    await db.refresh(product)
    assert product.stock_quantity == 1  # unchanged
    # Cart item survives so the user can retry.
    remaining = await db.execute(
        select(ShopCartItem).where(ShopCartItem.user_id == user.id)
    )
    assert remaining.scalar_one_or_none() is not None
