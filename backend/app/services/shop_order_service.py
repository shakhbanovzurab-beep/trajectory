"""Shop order service: create, manage, cancel orders."""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import delete, select, func, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.shop import (
    ShopOrder,
    ShopOrderItem,
    ShopProduct,
)
from app.services.shop_cart_service import get_cart, clear_cart
from app.services.shop_notification_service import (
    notify_order_created,
    notify_order_paid,
)

logger = logging.getLogger(__name__)

_CANCELLABLE = {"pending", "paid"}


def _generate_order_number() -> str:
    now = datetime.now(timezone.utc)
    short = uuid.uuid4().hex[:6].upper()
    return f"DX-{now:%Y%m%d}-{short}"


async def create_order_from_cart(
    db: AsyncSession,
    user_id: str,
    shipping_method: str = "digital",
    address_id: int | None = None,
    promo_code: str | None = None,
    notes: str | None = None,
    *,
    is_pro: bool = False,
) -> dict | None:
    """Create order from user's cart. Returns order dict or None if cart empty."""
    cart = await get_cart(db, user_id, is_pro=is_pro)
    if not cart["items"]:
        return None
    await _ensure_cart_stock(db, cart["items"])
    discount = await _resolve_discount(db, promo_code, cart["subtotal"])
    order = _build_order(
        user_id, cart["subtotal"], discount, shipping_method, notes,
    )
    db.add(order)
    await _create_order_items(db, order.id, cart["items"])
    if discount["promo_id"]:
        order.promo_code_id = discount["promo_id"]
    await clear_cart(db, user_id)
    await db.commit()
    await notify_order_created(db, order.id)
    return await get_order_detail(db, user_id, order.id)


def _build_order(
    user_id: str, subtotal: int, discount: dict,
    shipping_method: str, notes: str | None,
) -> ShopOrder:
    total = max(subtotal - discount["amount"], 0)
    return ShopOrder(
        id=str(uuid.uuid4()),
        user_id=user_id,
        order_number=_generate_order_number(),
        status="pending",
        payment_status="pending",
        subtotal=subtotal,
        discount_amount=discount["amount"],
        shipping_cost=0,
        total=total,
        shipping_method=shipping_method,
        notes=notes,
    )


async def _create_order_items(
    db: AsyncSession, order_id: str, cart_items: list[dict]
) -> None:
    for item in cart_items:
        db.add(ShopOrderItem(
            order_id=order_id,
            product_id=item["product_id"],
            product_title=item["product_title"],
            quantity=item["quantity"],
            unit_price=item["product_price"],
            total_price=item["total"],
        ))


async def _resolve_discount(
    db: AsyncSession, code: str | None, subtotal: int
) -> dict:
    """Validate promo and atomically reserve a use slot. Drop discount if reservation fails."""
    if not code:
        return {"amount": 0, "promo_id": None}
    from app.services.shop_promo_service import validate_promo, reserve_promo
    result = await validate_promo(db, code, subtotal)
    if not result["valid"]:
        return {"amount": 0, "promo_id": None}
    promo_id = result.get("promo_id")
    if promo_id and not await reserve_promo(db, promo_id):
        return {"amount": 0, "promo_id": None}
    return {"amount": result["discount_amount"], "promo_id": promo_id}


async def _ensure_cart_stock(db: AsyncSession, cart_items: list[dict]) -> None:
    """Atomically reserve stock for non-digital products.

    Why: two concurrent checkouts must not both pass the stock check for the
    same last unit. We lock the product rows with SELECT ... FOR UPDATE in a
    deterministic order (to avoid deadlocks), verify availability, and
    decrement inline — all in one transaction. Payment confirmation then does
    not re-decrement; cancel/delete restores reserved stock.
    """
    items_sorted = sorted(cart_items, key=lambda i: i["product_id"])
    product_ids = [i["product_id"] for i in items_sorted]
    if not product_ids:
        return
    rows = await db.execute(
        select(ShopProduct)
        .where(ShopProduct.id.in_(product_ids))
        .order_by(ShopProduct.id)
        .with_for_update()
    )
    products = {p.id: p for p in rows.scalars().all()}
    for item in items_sorted:
        product = products.get(item["product_id"])
        if not product:
            raise HTTPException(status_code=400, detail="Product no longer available")
        if product.product_type == "digital":
            continue
        if product.stock_quantity < item["quantity"]:
            raise HTTPException(
                status_code=400,
                detail=f"'{product.title}': доступно {product.stock_quantity} шт.",
            )
        product.stock_quantity -= item["quantity"]


async def create_quick_order(
    db: AsyncSession,
    user_id: str,
    product_id: str,
    shipping_method: str = "digital",
    promo_code: str | None = None,
    notes: str | None = None,
    *,
    is_pro: bool = False,
) -> dict | None:
    """One-click buy for a single product."""
    row = await db.execute(
        select(ShopProduct).where(
            ShopProduct.id == product_id, ShopProduct.is_active.is_(True)
        )
    )
    product = row.scalar_one_or_none()
    if not product:
        return None
    await _ensure_cart_stock(db, [{"product_id": product.id, "quantity": 1}])
    from app.services.shop_catalog_service import effective_price
    unit = effective_price(product, is_pro=is_pro)
    discount = await _resolve_discount(db, promo_code, unit)
    order = _build_order(
        user_id, unit, discount, shipping_method, notes,
    )
    db.add(order)
    db.add(ShopOrderItem(
        order_id=order.id,
        product_id=product.id,
        product_title=product.title,
        quantity=1,
        unit_price=unit,
        total_price=unit,
    ))
    await db.commit()
    await notify_order_created(db, order.id)
    return await get_order_detail(db, user_id, order.id)


async def get_user_orders(
    db: AsyncSession, user_id: str, page: int = 1, limit: int = 20
) -> tuple[list[dict], int]:
    total_q = await db.execute(
        select(func.count()).select_from(ShopOrder)
        .where(ShopOrder.user_id == user_id)
    )
    total = total_q.scalar() or 0
    rows = await db.execute(
        select(ShopOrder)
        .where(ShopOrder.user_id == user_id)
        .order_by(ShopOrder.created_at.desc())
        .offset((page - 1) * limit)
        .limit(limit)
    )
    orders = rows.scalars().all()
    # Batch fetch all items for the page in ONE query instead of N.
    items_by_order = await _get_order_items_batch(db, [o.id for o in orders])
    return [
        _order_to_dict(order, items_by_order.get(order.id, []))
        for order in orders
    ], total


async def _get_order_items_batch(
    db: AsyncSession, order_ids: list[str],
) -> dict[str, list[dict]]:
    """Single query returning every item for ``order_ids``, grouped by order.

    Replaces the per-order loop of ``_get_order_items`` — the N+1 source
    on order history pages.
    """
    if not order_ids:
        return {}
    rows = await db.execute(
        select(ShopOrderItem, ShopProduct.digital_file_s3_key)
        .join(ShopProduct, ShopProduct.id == ShopOrderItem.product_id)
        .where(ShopOrderItem.order_id.in_(order_ids))
    )
    grouped: dict[str, list[dict]] = {}
    for item, digital_key in rows.all():
        grouped.setdefault(item.order_id, []).append({
            "id": item.id, "product_id": item.product_id,
            "product_title": item.product_title, "quantity": item.quantity,
            "unit_price": item.unit_price, "total_price": item.total_price,
            "has_download": bool(digital_key),
        })
    return grouped


async def get_order_detail(
    db: AsyncSession, user_id: str, order_id: str
) -> dict | None:
    row = await db.execute(
        select(ShopOrder).where(
            ShopOrder.id == order_id, ShopOrder.user_id == user_id,
        )
    )
    order = row.scalar_one_or_none()
    if not order:
        return None
    items = await _get_order_items(db, order.id)
    return _order_to_dict(order, items)


async def _get_order_items(db: AsyncSession, order_id: str) -> list[dict]:
    rows = await db.execute(
        select(ShopOrderItem, ShopProduct.digital_file_s3_key)
        .join(ShopProduct, ShopProduct.id == ShopOrderItem.product_id)
        .where(ShopOrderItem.order_id == order_id)
    )
    return [
        {
            "id": i.id, "product_id": i.product_id,
            "product_title": i.product_title, "quantity": i.quantity,
            "unit_price": i.unit_price, "total_price": i.total_price,
            "has_download": bool(digital_key),
        }
        for i, digital_key in rows.all()
    ]


def _order_to_dict(order: ShopOrder, items: list[dict]) -> dict:
    return {
        "id": order.id,
        "order_number": order.order_number,
        "status": order.status,
        "payment_status": order.payment_status,
        "subtotal": order.subtotal,
        "discount_amount": order.discount_amount,
        "shipping_cost": order.shipping_cost,
        "total": order.total,
        "shipping_method": order.shipping_method,
        "tracking_number": order.tracking_number,
        "tracking_url": order.tracking_url,
        "delivery_provider": order.delivery_provider,
        "estimated_delivery": str(order.estimated_delivery)
        if order.estimated_delivery else None,
        "delivered_at": str(order.delivered_at) if order.delivered_at else None,
        "notes": order.notes,
        "items": items,
        "created_at": str(order.created_at) if order.created_at else None,
        "updated_at": str(order.updated_at) if order.updated_at else None,
    }


async def cancel_order(
    db: AsyncSession, user_id: str, order_id: str
) -> dict | None:
    row = await db.execute(
        select(ShopOrder).where(
            ShopOrder.id == order_id, ShopOrder.user_id == user_id,
        )
    )
    order = row.scalar_one_or_none()
    if not order or order.status not in _CANCELLABLE:
        return None
    order.status = "cancelled"
    await _restore_stock(db, order.id)
    await db.commit()
    # onupdate=func.now() → updated_at is server-generated; must be refreshed
    # before _order_to_dict or attribute access triggers a lazy fetch that
    # fails with MissingGreenlet under AsyncSession.
    await db.refresh(order)
    items = await _get_order_items(db, order.id)
    return _order_to_dict(order, items)


_DELETABLE = {"pending", "cancelled"}


async def delete_order(
    db: AsyncSession, user_id: str, order_id: str,
) -> bool:
    """Delete a pending or cancelled order permanently."""
    row = await db.execute(
        select(ShopOrder).where(
            ShopOrder.id == order_id, ShopOrder.user_id == user_id,
        )
    )
    order = row.scalar_one_or_none()
    if not order or order.status not in _DELETABLE:
        return False
    if order.status == "pending":
        await _restore_stock(db, order.id)
    await db.execute(
        delete(ShopOrderItem).where(ShopOrderItem.order_id == order.id)
    )
    await db.delete(order)
    await db.commit()
    return True


async def _restore_stock(db: AsyncSession, order_id: str) -> None:
    """Return reserved stock to inventory. Digital products have no stock."""
    rows = await db.execute(
        select(ShopOrderItem, ShopProduct.product_type)
        .join(ShopProduct, ShopProduct.id == ShopOrderItem.product_id)
        .where(ShopOrderItem.order_id == order_id)
    )
    for item, ptype in rows.all():
        if ptype == "digital":
            continue
        await db.execute(
            update(ShopProduct)
            .where(ShopProduct.id == item.product_id)
            .values(stock_quantity=ShopProduct.stock_quantity + item.quantity)
        )


async def update_order_status(
    db: AsyncSession, order_id: str, status: str,
    tracking_number: str | None = None,
    tracking_url: str | None = None,
) -> dict | None:
    """Admin: update order status."""
    row = await db.execute(
        select(ShopOrder).where(ShopOrder.id == order_id)
    )
    order = row.scalar_one_or_none()
    if not order:
        return None
    prev_status = order.status
    order.status = status
    if tracking_number:
        order.tracking_number = tracking_number
    if tracking_url:
        order.tracking_url = tracking_url
    if status == "delivered":
        order.delivered_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(order)  # fetch server-generated updated_at before serializing
    await _notify_status_change(db, order, prev_status, status)
    items = await _get_order_items(db, order.id)
    return _order_to_dict(order, items)


async def get_download_url(
    db: AsyncSession, user_id: str, order_id: str, item_id: int,
) -> str | None:
    """Return presigned download URL for a paid digital order item."""
    from app.services.s3_service import generate_presigned_url
    row = await db.execute(
        select(ShopOrder).where(
            ShopOrder.id == order_id, ShopOrder.user_id == user_id,
        )
    )
    order = row.scalar_one_or_none()
    if not order or order.payment_status != "paid":
        return None
    key = await _resolve_item_download_key(db, order_id, item_id)
    if not key:
        return None
    return generate_presigned_url(key, expires_in=900)


async def _resolve_item_download_key(
    db: AsyncSession, order_id: str, item_id: int,
) -> str | None:
    row = await db.execute(
        select(ShopOrderItem, ShopProduct.digital_file_s3_key)
        .join(ShopProduct, ShopProduct.id == ShopOrderItem.product_id)
        .where(
            ShopOrderItem.id == item_id,
            ShopOrderItem.order_id == order_id,
        )
    )
    hit = row.first()
    if not hit:
        return None
    return hit[1]


_WS_NOTIFY_STATUSES = {"paid", "processing", "shipped", "delivered", "cancelled"}


async def _notify_status_change(
    db: AsyncSession, order: ShopOrder, prev: str, current: str,
) -> None:
    if prev == current:
        return
    from app.services.shop_notification_service import (
        notify_order_shipped, notify_order_delivered,
    )
    if current == "shipped":
        await notify_order_shipped(db, order.id)
    elif current == "delivered":
        await notify_order_delivered(db, order.id)
    if current in _WS_NOTIFY_STATUSES:
        from app.api.ws import notify_shop_order_update

        await notify_shop_order_update(
            order.user_id, order.id, current, order.order_number
        )


async def mark_order_paid(
    db: AsyncSession, order_id: str, payment_id: str
) -> None:
    """Called by payment webhook on successful payment. Idempotent on webhook replay."""
    result = await db.execute(
        update(ShopOrder)
        .where(
            ShopOrder.id == order_id,
            ShopOrder.payment_status != "paid",
        )
        .values(
            payment_status="paid",
            status="paid",
            payment_id=payment_id,
        )
    )
    if (result.rowcount or 0) == 0:
        # Already paid — webhook replay or duplicate. Skip side effects.
        return
    # Stock was already reserved at order creation; only count the purchase.
    await _increment_purchase_counts(db, order_id)
    await db.commit()
    await notify_order_paid(db, order_id)
    order_row = await db.execute(
        select(ShopOrder.user_id, ShopOrder.order_number).where(
            ShopOrder.id == order_id
        )
    )
    paid = order_row.first()
    if paid:
        from app.api.ws import notify_shop_order_update

        await notify_shop_order_update(
            paid.user_id, order_id, "paid", paid.order_number
        )


async def _increment_purchase_counts(db: AsyncSession, order_id: str) -> None:
    rows = await db.execute(
        select(ShopOrderItem).where(ShopOrderItem.order_id == order_id)
    )
    for item in rows.scalars().all():
        await db.execute(
            update(ShopProduct)
            .where(ShopProduct.id == item.product_id)
            .values(purchase_count=ShopProduct.purchase_count + item.quantity)
        )
