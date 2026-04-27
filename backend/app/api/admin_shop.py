"""Admin shop management endpoints."""

from __future__ import annotations

import json
import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File
from fastapi.responses import StreamingResponse
from sqlalchemy import select, func, delete, and_, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.utils.sql import escape_like
from app.models.shop import (
    ShopCategory,
    ShopOrder,
    ShopProduct,
    ShopProductImage,
    ShopProductReview,
    ShopPromoCode,
)
from app.models.user import User
from app.schemas.shop import (
    BulkActionRequest,
    CategoryCreate,
    CategoryUpdate,
    OrderStatusUpdate,
    ParseRequest,
    ProductCreate,
    ProductUpdate,
    PromoCodeCreate,
    ShopDashboard,
)
from app.services.auth_service import get_admin_user
from app.services.shop_catalog_service import (
    invalidate_category_cache,
    record_price_change,
)
from app.services.shop_notification_service import (
    notify_back_in_stock,
    notify_price_drop,
)
from app.services.shop_order_service import update_order_status

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/admin/shop", tags=["admin-shop"])


# ── Dashboard ─────────────────────────────────────────────────

@router.get("/dashboard", response_model=ShopDashboard)
async def dashboard(
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    return await _build_dashboard(db)


async def _build_dashboard(db: AsyncSession) -> dict:
    products = await db.execute(
        select(
            func.count(),
            func.count().filter(ShopProduct.is_active.is_(True)),
        ).select_from(ShopProduct)
    )
    total_prod, active_prod = products.one()
    orders = await db.execute(
        select(
            func.count(),
            func.coalesce(func.sum(ShopOrder.total), 0),
        ).select_from(ShopOrder)
        .where(ShopOrder.payment_status == "paid")
    )
    total_orders, total_revenue = orders.one()
    today_orders = await db.execute(
        select(
            func.count(),
            func.coalesce(func.sum(ShopOrder.total), 0),
        ).select_from(ShopOrder)
        .where(
            ShopOrder.payment_status == "paid",
            func.date(ShopOrder.created_at) == func.current_date(),
        )
    )
    orders_today, revenue_today = today_orders.one()
    pending_q = await db.execute(
        select(func.count()).select_from(ShopOrder)
        .where(ShopOrder.status == "pending")
    )
    avg_val = int(total_revenue / total_orders) if total_orders else 0
    return {
        "total_products": total_prod,
        "active_products": active_prod,
        "total_orders": total_orders,
        "total_revenue": int(total_revenue),
        "orders_today": orders_today,
        "revenue_today": int(revenue_today),
        "avg_order_value": avg_val,
        "pending_orders": pending_q.scalar() or 0,
    }


@router.get("/analytics")
async def shop_analytics(
    days: int = Query(default=30, ge=7, le=365),
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.services.shop_analytics_service import build_shop_analytics
    return await build_shop_analytics(db, days)


# ── Categories CRUD ───────────────────────────────────────────

@router.get("/categories")
async def list_categories(
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    rows = await db.execute(
        select(ShopCategory).order_by(ShopCategory.sort_order)
    )
    return [_cat_dict(c) for c in rows.scalars().all()]


@router.post("/categories")
async def create_category(
    req: CategoryCreate,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    cat = ShopCategory(id=str(uuid.uuid4()), **req.model_dump())
    db.add(cat)
    await db.commit()
    await invalidate_category_cache()
    await db.refresh(cat)
    return _cat_dict(cat)


@router.patch("/categories/{cat_id}")
async def update_category(
    cat_id: str,
    req: CategoryUpdate,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    row = await db.execute(
        select(ShopCategory).where(ShopCategory.id == cat_id)
    )
    cat = row.scalar_one_or_none()
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found")
    for field, val in req.model_dump(exclude_none=True).items():
        setattr(cat, field, val)
    await db.commit()
    await invalidate_category_cache()
    return _cat_dict(cat)


@router.delete("/categories/{cat_id}")
async def delete_category(
    cat_id: str,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await db.execute(delete(ShopCategory).where(ShopCategory.id == cat_id))
    await db.commit()
    await invalidate_category_cache()
    return {"ok": True}


def _cat_dict(c: ShopCategory) -> dict:
    return {
        "id": c.id, "parent_id": c.parent_id, "name": c.name,
        "name_en": c.name_en, "slug": c.slug, "description": c.description,
        "icon_url": c.icon_url, "sort_order": c.sort_order,
        "is_active": c.is_active,
    }


# ── Products CRUD ─────────────────────────────────────────────

@router.get("/products")
async def list_products(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    q: str | None = None,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    conditions = []
    if q:
        conditions.append(ShopProduct.title.ilike(f"%{escape_like(q)}%"))
    where = and_(*conditions) if conditions else True
    total_q = await db.execute(
        select(func.count()).select_from(ShopProduct).where(where)
    )
    rows = await db.execute(
        select(ShopProduct).where(where)
        .order_by(ShopProduct.created_at.desc())
        .offset((page - 1) * limit).limit(limit)
    )
    products = rows.scalars().all()
    return {
        "data": [_prod_dict(p) for p in products],
        "total": total_q.scalar() or 0,
        "page": page,
        "limit": limit,
    }


@router.post("/products")
async def create_product(
    req: ProductCreate,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    product = ShopProduct(id=str(uuid.uuid4()), **req.model_dump())
    db.add(product)
    await db.commit()
    await db.refresh(product)
    return _prod_dict(product)


@router.patch("/products/{product_id}")
async def update_product(
    product_id: str,
    req: ProductUpdate,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    row = await db.execute(
        select(ShopProduct).where(ShopProduct.id == product_id)
    )
    product = row.scalar_one_or_none()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    old_price = product.price
    old_stock = product.stock_quantity
    for field, val in req.model_dump(exclude_none=True).items():
        setattr(product, field, val)
    await db.commit()
    if req.price and req.price != old_price:
        await record_price_change(db, product_id, old_price, req.price)
        await notify_price_drop(db, product_id, old_price, req.price)
    if req.stock_quantity is not None and req.stock_quantity != old_stock:
        await notify_back_in_stock(
            db, product_id, old_stock, req.stock_quantity,
        )
    return _prod_dict(product)


@router.delete("/products/{product_id}")
async def delete_product(
    product_id: str,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await db.execute(delete(ShopProduct).where(ShopProduct.id == product_id))
    await db.commit()
    return {"ok": True}


@router.post("/products/bulk-action")
async def bulk_action(
    req: BulkActionRequest,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    ids = req.product_ids
    handler = _BULK_HANDLERS.get(req.action)
    if not handler:
        raise HTTPException(400, f"Unknown action: {req.action}")
    count = await handler(db, ids, req.value)
    await db.commit()
    return {"ok": True, "affected": count}


async def _bulk_delete(db: AsyncSession, ids: list[str], _v: str | None) -> int:
    r = await db.execute(delete(ShopProduct).where(ShopProduct.id.in_(ids)))
    return r.rowcount  # type: ignore[return-value]


async def _bulk_set_type(db: AsyncSession, ids: list[str], val: str | None) -> int:
    if not val:
        raise HTTPException(400, "value required for set_type")
    r = await db.execute(
        update(ShopProduct).where(ShopProduct.id.in_(ids)).values(product_type=val)
    )
    return r.rowcount  # type: ignore[return-value]


async def _bulk_move_category(db: AsyncSession, ids: list[str], val: str | None) -> int:
    if not val:
        raise HTTPException(400, "value required for move_category")
    r = await db.execute(
        update(ShopProduct).where(ShopProduct.id.in_(ids)).values(category_id=val)
    )
    return r.rowcount  # type: ignore[return-value]


async def _bulk_activate(db: AsyncSession, ids: list[str], _v: str | None) -> int:
    r = await db.execute(
        update(ShopProduct).where(ShopProduct.id.in_(ids)).values(is_active=True)
    )
    return r.rowcount  # type: ignore[return-value]


async def _bulk_deactivate(db: AsyncSession, ids: list[str], _v: str | None) -> int:
    r = await db.execute(
        update(ShopProduct).where(ShopProduct.id.in_(ids)).values(is_active=False)
    )
    return r.rowcount  # type: ignore[return-value]


_BULK_HANDLERS = {
    "delete": _bulk_delete,
    "set_type": _bulk_set_type,
    "move_category": _bulk_move_category,
    "activate": _bulk_activate,
    "deactivate": _bulk_deactivate,
}


def _prod_dict(p: ShopProduct) -> dict:
    return {
        "id": p.id, "category_id": p.category_id, "sku": p.sku,
        "title": p.title, "slug": p.slug, "product_type": p.product_type,
        "price": p.price, "pro_price": p.pro_price,
        "compare_at_price": p.compare_at_price,
        "stock_quantity": p.stock_quantity, "is_active": p.is_active,
        "is_featured": p.is_featured, "avg_rating": p.avg_rating,
        "review_count": p.review_count, "purchase_count": p.purchase_count,
        "tags": p.tags or [],
        "created_at": str(p.created_at) if p.created_at else None,
    }


# ── Book parser ──────────────────────────────────────────────

@router.post("/parse")
async def parse_books(
    req: ParseRequest,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    """Parse book URLs with SSE progress streaming."""
    logger.info("Parse request: %d URLs, category=%s", len(req.urls), req.category_id)
    category_id = await _resolve_category(req.category_id, db)

    async def _stream():
        total = len(req.urls)
        created = 0
        for idx, url in enumerate(req.urls):
            result = await _parse_single_url(url, category_id, db)
            if result["success"]:
                created += 1
            event = {
                "index": idx, "total": total, "created": created,
                "result": result,
            }
            yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        _stream(), media_type="text/event-stream",
        headers={"X-Accel-Buffering": "no", "Cache-Control": "no-cache"},
    )


async def _resolve_category(
    category_id: str | None, db: AsyncSession,
) -> str:
    """Find or create a default 'Книги' category."""
    if category_id:
        row = await db.execute(
            select(ShopCategory).where(ShopCategory.id == category_id)
        )
        if row.scalar_one_or_none():
            return category_id
    row = await db.execute(
        select(ShopCategory).where(ShopCategory.slug == "knigi")
    )
    cat = row.scalar_one_or_none()
    if cat:
        return cat.id
    cat = ShopCategory(
        id=str(uuid.uuid4()), name="Книги",
        slug="knigi", is_active=True,
    )
    db.add(cat)
    await db.flush()
    return cat.id


async def _parse_single_url(
    url: str, category_id: str, db: AsyncSession,
) -> dict:
    """Parse a single URL and create product. Returns result dict."""
    from app.services.shop_parser_service import (
        create_product_from_parsed,
        get_parser_for_url,
    )
    try:
        parser = get_parser_for_url(url)
        parsed = await parser(url)
        product = await create_product_from_parsed(parsed, category_id, db)
        return {
            "url": url, "success": True,
            "product_id": product["id"], "title": product["title"],
            "error": None,
        }
    except Exception as exc:
        return {
            "url": url, "success": False,
            "product_id": None, "title": None,
            "error": str(exc),
        }


# ── Product images ────────────────────────────────────────────

@router.post("/products/{product_id}/images")
async def upload_image(
    product_id: str,
    file: UploadFile = File(...),
    is_primary: bool = False,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.services.s3_service import _get_client
    from app.config import settings
    content = await file.read()
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large (max 10MB)")
    import os as _os
    import re as _re
    ext = _os.path.splitext(file.filename or "")[1].lower()
    _ext_to_ct = {
        ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
        ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif",
    }
    if ext not in _ext_to_ct:
        raise HTTPException(status_code=400, detail="Unsupported image type")
    safe_name = _re.sub(r"[^\w.\-]", "_", file.filename or "image.jpg")
    s3_key = f"shop-products/{product_id}/{safe_name}"
    client = _get_client()
    client.put_object(
        Bucket=settings.s3_bucket,
        Key=s3_key,
        Body=content,
        ContentType=_ext_to_ct[ext],
    )
    url = f"{settings.s3_public_url}/{s3_key}" if settings.s3_public_url else s3_key
    img = ShopProductImage(
        product_id=product_id, s3_key=s3_key, url=url,
        alt_text=file.filename, is_primary=is_primary,
    )
    db.add(img)
    await db.commit()
    await db.refresh(img)
    return {"id": img.id, "url": img.url, "is_primary": img.is_primary}


@router.post("/products/{product_id}/preview")
async def upload_preview(
    product_id: str,
    file: UploadFile = File(...),
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Upload preview/sample file (TOC, excerpts) for a product."""
    from app.services.s3_service import _get_client
    from app.config import settings
    import os as _os
    import re as _re
    content = await file.read()
    if len(content) > 20 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large (max 20MB)")
    ext = _os.path.splitext(file.filename or "")[1].lower()
    _ext_to_ct = {
        ".pdf": "application/pdf",
        ".epub": "application/epub+zip",
        ".djvu": "image/vnd.djvu",
        ".doc": "application/msword",
        ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ".txt": "text/plain",
    }
    if ext not in _ext_to_ct:
        raise HTTPException(status_code=400, detail="Unsupported preview file type")
    safe_name = _re.sub(r"[^\w.\-]", "_", file.filename or "preview.pdf")
    s3_key = f"shop-previews/{product_id}/{safe_name}"
    client = _get_client()
    client.put_object(
        Bucket=settings.s3_bucket,
        Key=s3_key,
        Body=content,
        ContentType=_ext_to_ct[ext],
    )
    await db.execute(
        update(ShopProduct)
        .where(ShopProduct.id == product_id)
        .values(preview_file_s3_key=s3_key)
    )
    await db.commit()
    url = f"{settings.s3_public_url}/{s3_key}" if settings.s3_public_url else s3_key
    return {"ok": True, "preview_url": url}


@router.delete("/products/{product_id}/images/{img_id}")
async def delete_image(
    product_id: str,
    img_id: int,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await db.execute(
        delete(ShopProductImage).where(
            ShopProductImage.id == img_id,
            ShopProductImage.product_id == product_id,
        )
    )
    await db.commit()
    return {"ok": True}


# ── Orders management ─────────────────────────────────────────

@router.get("/orders")
async def admin_list_orders(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=100),
    status: str | None = None,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    conditions = []
    if status:
        conditions.append(ShopOrder.status == status)
    where = and_(*conditions) if conditions else True
    total_q = await db.execute(
        select(func.count()).select_from(ShopOrder).where(where)
    )
    rows = await db.execute(
        select(ShopOrder).where(where)
        .order_by(ShopOrder.created_at.desc())
        .offset((page - 1) * limit).limit(limit)
    )
    return {
        "data": [_order_dict(o) for o in rows.scalars().all()],
        "total": total_q.scalar() or 0,
        "page": page,
        "limit": limit,
    }


@router.patch("/orders/{order_id}")
async def admin_update_order(
    order_id: str,
    req: OrderStatusUpdate,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    result = await update_order_status(
        db, order_id, req.status, req.tracking_number, req.tracking_url,
    )
    if not result:
        raise HTTPException(status_code=404, detail="Order not found")
    return result


def _order_dict(o: ShopOrder) -> dict:
    return {
        "id": o.id, "order_number": o.order_number, "user_id": o.user_id,
        "status": o.status, "payment_status": o.payment_status,
        "total": o.total, "shipping_method": o.shipping_method,
        "created_at": str(o.created_at) if o.created_at else None,
    }


# ── Promo codes CRUD ─────────────────────────────────────────

@router.get("/promo-codes")
async def list_promos(
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    rows = await db.execute(
        select(ShopPromoCode).order_by(ShopPromoCode.id.desc())
    )
    return [_promo_dict(p) for p in rows.scalars().all()]


@router.post("/promo-codes")
async def create_promo(
    req: PromoCodeCreate,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    promo = ShopPromoCode(**req.model_dump())
    promo.code = promo.code.upper()
    db.add(promo)
    await db.commit()
    await db.refresh(promo)
    return _promo_dict(promo)


@router.delete("/promo-codes/{promo_id}")
async def delete_promo(
    promo_id: int,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await db.execute(
        delete(ShopPromoCode).where(ShopPromoCode.id == promo_id)
    )
    await db.commit()
    return {"ok": True}


def _promo_dict(p: ShopPromoCode) -> dict:
    return {
        "id": p.id, "code": p.code, "discount_type": p.discount_type,
        "discount_value": p.discount_value,
        "min_order_amount": p.min_order_amount,
        "max_uses": p.max_uses, "used_count": p.used_count,
        "is_active": p.is_active,
        "valid_from": str(p.valid_from) if p.valid_from else None,
        "valid_until": str(p.valid_until) if p.valid_until else None,
        "created_at": str(p.created_at) if p.created_at else None,
    }


# ── Reviews moderation ────────────────────────────────────────

@router.get("/reviews")
async def admin_list_reviews(
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=20, ge=1, le=50),
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    total_q = await db.execute(
        select(func.count()).select_from(ShopProductReview)
    )
    rows = await db.execute(
        select(ShopProductReview)
        .order_by(ShopProductReview.created_at.desc())
        .offset((page - 1) * limit).limit(limit)
    )
    return {
        "data": [_review_dict(r) for r in rows.scalars().all()],
        "total": total_q.scalar() or 0,
        "page": page,
        "limit": limit,
    }


@router.patch("/reviews/{review_id}")
async def admin_update_review(
    review_id: int,
    is_approved: bool,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await db.execute(
        update(ShopProductReview)
        .where(ShopProductReview.id == review_id)
        .values(is_approved=is_approved)
    )
    await db.commit()
    return {"ok": True}


def _review_dict(r: ShopProductReview) -> dict:
    return {
        "id": r.id, "product_id": r.product_id, "user_id": r.user_id,
        "rating": r.rating, "title": r.title, "text": r.text,
        "is_approved": r.is_approved, "helpful_count": r.helpful_count,
        "created_at": str(r.created_at) if r.created_at else None,
    }


# ── Embedding generation ──────────────────────────────────────

@router.post("/products/{product_id}/embed")
async def embed_product(
    product_id: str,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    row = await db.execute(
        select(ShopProduct).where(ShopProduct.id == product_id)
    )
    product = row.scalar_one_or_none()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    text = _product_embed_text(product)
    from app.services.embedding_service import embed_text
    vec = embed_text(text)
    await db.execute(
        update(ShopProduct)
        .where(ShopProduct.id == product_id)
        .values(embedding=vec)
    )
    await db.commit()
    return {"ok": True, "text_used": text[:200]}


@router.post("/products/bulk-embed")
async def bulk_embed(
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    rows = await db.execute(
        select(ShopProduct).where(ShopProduct.embedding.is_(None))
    )
    products = rows.scalars().all()
    if not products:
        return {"embedded": 0}
    from app.services.embedding_service import embed_texts
    texts = [_product_embed_text(p) for p in products]
    vectors = embed_texts(texts)
    for product, vec in zip(products, vectors):
        await db.execute(
            update(ShopProduct)
            .where(ShopProduct.id == product.id)
            .values(embedding=vec)
        )
    await db.commit()
    return {"embedded": len(products)}


def _product_embed_text(p: ShopProduct) -> str:
    parts = [p.title]
    meta = p.metadata_json or {}
    if meta.get("author"):
        parts.append(meta["author"])
    if p.tags:
        parts.append(", ".join(p.tags[:10]))
    if p.short_description:
        parts.append(p.short_description[:500])
    return " | ".join(parts)
