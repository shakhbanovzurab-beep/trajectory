"""Shop orders and checkout endpoints (authenticated)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.shop import (
    AddressCreate,
    AddressUpdate,
    CheckoutRequest,
    OrderListResponse,
    OrderUpdateRequest,
    PromoValidateRequest,
    PromoValidateResponse,
    QuickBuyRequest,
    ReturnRequest,
)
from app.services.auth_service import check_is_pro, get_current_user
from app.services.shop_order_service import (
    cancel_order,
    create_order_from_cart,
    create_quick_order,
    delete_order,
    get_order_detail,
    get_user_orders,
)
from app.services.shop_payment_service import initiate_order_payment
from app.services.shop_promo_service import validate_promo
from app.services.shop_order_service import get_download_url
from app.services.shop_invoice_service import generate_order_invoice

router = APIRouter(prefix="/shop", tags=["shop-orders"])


# ── Checkout ──────────────────────────────────────────────────

@router.post("/checkout")
async def checkout(
    req: CheckoutRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    order = await create_order_from_cart(
        db, user.id,
        shipping_method=req.shipping_method,
        address_id=req.address_id,
        promo_code=req.promo_code,
        notes=req.notes,
        is_pro=check_is_pro(user),
    )
    if not order:
        raise HTTPException(status_code=400, detail="Cart is empty")
    return order


@router.post("/checkout/quick")
async def checkout_quick(
    req: QuickBuyRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    order = await create_quick_order(
        db, user.id, req.product_id,
        shipping_method=req.shipping_method,
        promo_code=req.promo_code,
        notes=req.notes,
        is_pro=check_is_pro(user),
    )
    if not order:
        raise HTTPException(status_code=400, detail="Product not found")
    return order


# ── Order payment ─────────────────────────────────────────────

@router.post("/orders/{order_id}/pay")
async def pay_order(
    order_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    order = await get_order_detail(db, user.id, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order["payment_status"] == "paid":
        raise HTTPException(status_code=400, detail="Already paid")
    result = await initiate_order_payment(
        db, user.id, order_id, order["total"],
        user.email, order["order_number"],
    )
    if "error" in result:
        raise HTTPException(status_code=503, detail=result["error"])
    return result


# ── Orders ────────────────────────────────────────────────────

@router.get("/orders", response_model=OrderListResponse)
async def list_orders(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    data, total = await get_user_orders(db, user.id, page, limit)
    return {"data": data, "total": total, "page": page, "limit": limit}


_UNREAD_SHOP_STATUSES = ("paid", "processing", "shipped", "delivered", "cancelled")


@router.get("/orders/unread-count")
async def orders_unread_count(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from sqlalchemy import and_, func, or_, select
    from app.models.shop import ShopOrder

    query = select(func.count(ShopOrder.id)).where(
        ShopOrder.user_id == user.id,
        ShopOrder.status.in_(_UNREAD_SHOP_STATUSES),
        or_(
            ShopOrder.viewed_at.is_(None),
            and_(
                ShopOrder.updated_at.isnot(None),
                ShopOrder.viewed_at < ShopOrder.updated_at,
            ),
        ),
    )
    count = (await db.execute(query)).scalar_one() or 0
    return {"count": int(count)}


@router.post("/orders/mark-viewed")
async def orders_mark_viewed(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from sqlalchemy import func, update
    from app.models.shop import ShopOrder

    await db.execute(
        update(ShopOrder)
        .where(ShopOrder.user_id == user.id)
        .values(viewed_at=func.now())
    )
    await db.commit()
    return {"ok": True}


@router.get("/orders/{order_id}")
async def order_detail(
    order_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    order = await get_order_detail(db, user.id, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    return order


@router.patch("/orders/{order_id}")
async def update_order(
    order_id: str,
    req: OrderUpdateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Update pending order delivery info (notes, shipping_method)."""
    from sqlalchemy import select
    from app.models.shop import ShopOrder
    row = await db.execute(
        select(ShopOrder).where(
            ShopOrder.id == order_id,
            ShopOrder.user_id == user.id,
            ShopOrder.status == "pending",
        )
    )
    order = row.scalar_one_or_none()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if req.notes is not None:
        order.notes = req.notes
    if req.shipping_method is not None:
        order.shipping_method = req.shipping_method
    await db.commit()
    return await get_order_detail(db, user.id, order_id)


@router.post("/orders/{order_id}/cancel")
async def cancel(
    order_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    result = await cancel_order(db, user.id, order_id)
    if not result:
        raise HTTPException(status_code=400, detail="Cannot cancel this order")
    return result


@router.delete("/orders/{order_id}")
async def delete_order_endpoint(
    order_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    ok = await delete_order(db, user.id, order_id)
    if not ok:
        raise HTTPException(
            status_code=400, detail="Cannot delete this order",
        )
    return {"ok": True}


@router.get("/orders/{order_id}/invoice")
async def download_invoice(
    order_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Generate and return a PDF invoice for the order."""
    result = await generate_order_invoice(db, user.id, order_id)
    if not result:
        raise HTTPException(status_code=404, detail="Order not found")
    pdf_bytes, filename = result
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/orders/{order_id}/items/{item_id}/download")
async def download_order_item(
    order_id: str,
    item_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return a short-lived presigned URL for a paid digital order item."""
    url = await get_download_url(db, user.id, order_id, item_id)
    if not url:
        raise HTTPException(status_code=404, detail="Download not available")
    return {"url": url}


@router.post("/orders/{order_id}/return")
async def request_return(
    order_id: str,
    req: ReturnRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    order = await get_order_detail(db, user.id, order_id)
    if not order or order["status"] != "delivered":
        raise HTTPException(status_code=400, detail="Cannot return this order")
    return {"message": "Return request submitted", "order_id": order_id}


# ── Promo ─────────────────────────────────────────────────────

@router.post("/promo/validate", response_model=PromoValidateResponse)
async def validate_promo_code(
    req: PromoValidateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.services.shop_cart_service import get_cart
    cart = await get_cart(db, user.id, is_pro=check_is_pro(user))
    return await validate_promo(db, req.code, cart["subtotal"])


# ── Addresses ─────────────────────────────────────────────────

@router.get("/addresses")
async def list_addresses(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    from sqlalchemy import select
    from app.models.shop import ShopUserAddress
    rows = await db.execute(
        select(ShopUserAddress)
        .where(ShopUserAddress.user_id == user.id)
        .order_by(ShopUserAddress.is_default.desc(), ShopUserAddress.id)
    )
    return [_addr_dict(a) for a in rows.scalars().all()]


@router.post("/addresses")
async def create_address(
    req: AddressCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.models.shop import ShopUserAddress
    addr = ShopUserAddress(
        user_id=user.id,
        label=req.label, full_name=req.full_name, phone=req.phone,
        city=req.city, street=req.street, zip_code=req.zip_code,
        is_default=req.is_default,
    )
    db.add(addr)
    await db.commit()
    await db.refresh(addr)
    return _addr_dict(addr)


@router.patch("/addresses/{addr_id}")
async def update_address(
    addr_id: int,
    req: AddressUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from sqlalchemy import select
    from app.models.shop import ShopUserAddress
    row = await db.execute(
        select(ShopUserAddress).where(
            ShopUserAddress.id == addr_id, ShopUserAddress.user_id == user.id,
        )
    )
    addr = row.scalar_one_or_none()
    if not addr:
        raise HTTPException(status_code=404, detail="Address not found")
    for field, val in req.model_dump(exclude_none=True).items():
        setattr(addr, field, val)
    await db.commit()
    return _addr_dict(addr)


@router.delete("/addresses/{addr_id}")
async def delete_address(
    addr_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from sqlalchemy import delete
    from app.models.shop import ShopUserAddress
    await db.execute(
        delete(ShopUserAddress).where(
            ShopUserAddress.id == addr_id, ShopUserAddress.user_id == user.id,
        )
    )
    await db.commit()
    return {"ok": True}


def _addr_dict(a) -> dict:
    return {
        "id": a.id, "label": a.label, "full_name": a.full_name,
        "phone": a.phone, "city": a.city, "street": a.street,
        "zip_code": a.zip_code, "is_default": a.is_default,
    }
