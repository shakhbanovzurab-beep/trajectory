"""Shop API: catalog (public), cart/wishlist/checkout (authenticated)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.shop import ShopWishlistItem, ShopProduct, ShopProductImage
from app.models.user import User
from app.schemas.shop import (
    CartAddRequest,
    CartUpdateRequest,
    ProductFilterParams,
    ProductListResponse,
    WishlistAddRequest,
)
from app.services.auth_service import check_is_pro, get_current_user, get_optional_user
from app.services.shop_cart_service import (
    add_to_cart,
    clear_cart,
    get_cart,
    remove_from_cart,
    update_cart_item,
)
from app.services.shop_catalog_service import (
    get_category_by_slug,
    get_featured_products,
    get_new_products,
    get_product_by_slug,
    list_categories,
    list_products,
)

router = APIRouter(prefix="/shop", tags=["shop"])


# ── Catalog ───────────────────────────────────────────────────

@router.get("/categories")
async def get_categories(
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    return await list_categories(db)


@router.get("/categories/{slug}")
async def get_category(
    slug: str,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    cat = await get_category_by_slug(db, slug)
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found")
    return cat


@router.get("/products", response_model=ProductListResponse)
async def get_products(
    filters: ProductFilterParams = Depends(),
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    data, total = await list_products(
        db, category_slug=filters.category_slug, query=filters.q,
        min_price=filters.min_price, max_price=filters.max_price,
        rating_min=filters.rating_min, sort=filters.sort,
        tags=filters.tag_list, product_type=filters.product_type,
        pagination=(filters.page, filters.limit),
    )
    return {"data": data, "total": total, "page": filters.page, "limit": filters.limit}


@router.get("/products/featured")
async def featured(
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    return await get_featured_products(db)


@router.get("/products/new")
async def new_arrivals(
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    return await get_new_products(db)


@router.get("/products/{slug}")
async def get_product(
    slug: str,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    product = await get_product_by_slug(db, slug, user_id=user.id if user else None)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return product


# ── Cart ──────────────────────────────────────────────────────

@router.get("/cart")
async def cart_get(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    return await get_cart(db, user.id, is_pro=check_is_pro(user))


@router.post("/cart")
async def cart_add(
    req: CartAddRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    return await add_to_cart(db, user.id, req.product_id, req.quantity, is_pro=check_is_pro(user))


@router.patch("/cart/{item_id}")
async def cart_update(
    item_id: int,
    req: CartUpdateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    return await update_cart_item(db, user.id, item_id, req.quantity, is_pro=check_is_pro(user))


@router.delete("/cart/{item_id}")
async def cart_remove(
    item_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await remove_from_cart(db, user.id, item_id)
    return {"ok": True}


@router.delete("/cart")
async def cart_clear(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await clear_cart(db, user.id)
    return {"ok": True}


# ── Wishlist ──────────────────────────────────────────────────

@router.get("/wishlist")
async def wishlist_list(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    rows = await db.execute(
        select(ShopWishlistItem).where(ShopWishlistItem.user_id == user.id)
    )
    items = rows.scalars().all()
    return await _enrich_wishlist(db, items)


async def _enrich_wishlist(
    db: AsyncSession, items: list[ShopWishlistItem]
) -> list[dict]:
    if not items:
        return []
    pids = [i.product_id for i in items]
    prod_rows = await db.execute(
        select(ShopProduct).where(ShopProduct.id.in_(pids))
    )
    products = {p.id: p for p in prod_rows.scalars().all()}
    img_rows = await db.execute(
        select(ShopProductImage).where(
            ShopProductImage.product_id.in_(pids),
            ShopProductImage.is_primary.is_(True),
        )
    )
    images = {i.product_id: i.url for i in img_rows.scalars().all()}
    result = []
    for item in items:
        p = products.get(item.product_id)
        if not p:
            continue
        result.append({
            "id": item.id,
            "product_id": p.id,
            "product_title": p.title,
            "product_slug": p.slug,
            "product_price": p.price,
            "product_image_url": images.get(p.id),
            "notify_price_drop": item.notify_price_drop,
            "added_at": str(item.added_at) if item.added_at else None,
        })
    return result


@router.post("/wishlist")
async def wishlist_add(
    req: WishlistAddRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    existing = await db.execute(
        select(ShopWishlistItem).where(
            ShopWishlistItem.user_id == user.id,
            ShopWishlistItem.product_id == req.product_id,
        )
    )
    if existing.scalar_one_or_none():
        return {"ok": True}
    db.add(ShopWishlistItem(
        user_id=user.id,
        product_id=req.product_id,
        notify_price_drop=req.notify_price_drop,
    ))
    await db.commit()
    return {"ok": True}


@router.delete("/wishlist/{product_id}")
async def wishlist_remove(
    product_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    await db.execute(
        delete(ShopWishlistItem).where(
            ShopWishlistItem.user_id == user.id,
            ShopWishlistItem.product_id == product_id,
        )
    )
    await db.commit()
    return {"ok": True}
