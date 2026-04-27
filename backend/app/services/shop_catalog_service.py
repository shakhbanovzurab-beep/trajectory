"""Shop catalog service: listing, filtering, search, embeddings."""

from __future__ import annotations

import logging
from typing import Any

from sqlalchemy import Integer, and_, cast, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.shop import (
    ShopCategory,
    ShopProduct,
    ShopProductImage,
    ShopProductView,
    ShopPriceHistory,
)
from app.services.cache_service import cache_get, cache_set, cache_delete_pattern

logger = logging.getLogger(__name__)

_CATEGORY_CACHE_KEY = "shop:categories"
_CATEGORY_CACHE_TTL = 600  # 10 min


def effective_price(product: ShopProduct, *, is_pro: bool = False) -> int:
    """Pro price only for Pro users; otherwise retail price."""
    if is_pro and product.pro_price is not None and product.pro_price < product.price:
        return product.pro_price
    return product.price


async def list_categories(db: AsyncSession) -> list[dict]:
    """Return active categories as a flat list (frontend builds tree)."""
    cached = await cache_get(_CATEGORY_CACHE_KEY)
    if cached:
        return cached
    rows = await db.execute(
        select(ShopCategory)
        .where(ShopCategory.is_active.is_(True))
        .order_by(ShopCategory.sort_order, ShopCategory.name)
    )
    cats = [_cat_to_dict(r) for r in rows.scalars().all()]
    await cache_set(_CATEGORY_CACHE_KEY, cats, _CATEGORY_CACHE_TTL)
    return cats


def _cat_to_dict(cat: ShopCategory) -> dict:
    return {
        "id": cat.id,
        "parent_id": cat.parent_id,
        "name": cat.name,
        "name_en": cat.name_en,
        "slug": cat.slug,
        "description": cat.description,
        "icon_url": cat.icon_url,
        "sort_order": cat.sort_order,
        "is_active": cat.is_active,
    }


async def get_category_by_slug(db: AsyncSession, slug: str) -> dict | None:
    row = await db.execute(
        select(ShopCategory).where(ShopCategory.slug == slug)
    )
    cat = row.scalar_one_or_none()
    if not cat:
        return None
    count_q = await db.execute(
        select(func.count())
        .select_from(ShopProduct)
        .where(ShopProduct.category_id == cat.id, ShopProduct.is_active.is_(True))
    )
    result = _cat_to_dict(cat)
    result["product_count"] = count_q.scalar() or 0
    return result


async def list_products(
    db: AsyncSession,
    *,
    category_slug: str | None = None,
    query: str | None = None,
    min_price: int | None = None,
    max_price: int | None = None,
    rating_min: float | None = None,
    sort: str = "newest",
    tags: list[str] | None = None,
    product_type: str | None = None,
    pagination: tuple[int, int] = (1, 20),
) -> tuple[list[dict], int]:
    """List products with filters, sorting, pagination."""
    page, limit = pagination
    conditions = [ShopProduct.is_active.is_(True)]
    conditions = _apply_filters(
        conditions, category_slug, query, min_price, max_price,
        rating_min, tags, product_type,
    )
    base = select(ShopProduct).where(and_(*conditions))
    count_q = select(func.count()).select_from(ShopProduct).where(and_(*conditions))
    total = (await db.execute(count_q)).scalar() or 0
    base = _apply_sort(base, sort)
    offset = (page - 1) * limit
    rows = await db.execute(base.offset(offset).limit(limit))
    products = rows.scalars().all()
    result = await _enrich_products(db, products)
    return result, total


def _apply_filters(
    conditions: list,
    category_slug: str | None,
    query: str | None,
    min_price: int | None,
    max_price: int | None,
    rating_min: float | None,
    tags: list[str] | None,
    product_type: str | None,
) -> list:
    if category_slug:
        conditions.append(
            ShopProduct.category_id.in_(
                select(ShopCategory.id).where(ShopCategory.slug == category_slug)
            )
        )
    if query:
        like = f"%{query}%"
        conditions.append(
            or_(ShopProduct.title.ilike(like), ShopProduct.short_description.ilike(like))
        )
    if min_price is not None:
        conditions.append(ShopProduct.price >= min_price)
    if max_price is not None:
        conditions.append(ShopProduct.price <= max_price)
    if rating_min is not None:
        conditions.append(ShopProduct.avg_rating >= rating_min)
    if product_type:
        conditions.append(ShopProduct.product_type == product_type)
    if tags:
        for tag in tags[:5]:
            conditions.append(ShopProduct.tags.op("@>")(f'["{tag}"]'))
    return conditions


def _apply_sort(stmt: Any, sort: str) -> Any:
    sort_map = {
        "newest": ShopProduct.created_at.desc(),
        "price_asc": ShopProduct.price.asc(),
        "price_desc": ShopProduct.price.desc(),
        "rating": ShopProduct.avg_rating.desc(),
        "popular": ShopProduct.purchase_count.desc(),
    }
    return stmt.order_by(sort_map.get(sort, ShopProduct.created_at.desc()))


async def _enrich_products(db: AsyncSession, products: list) -> list[dict]:
    if not products:
        return []
    product_ids = [p.id for p in products]
    images = await _get_primary_images(db, product_ids)
    cat_ids = list({p.category_id for p in products})
    cats = await _get_category_names(db, cat_ids)
    return [_product_to_dict(p, images, cats) for p in products]


async def _get_primary_images(
    db: AsyncSession, product_ids: list[str]
) -> dict[str, dict]:
    rows = await db.execute(
        select(ShopProductImage)
        .where(
            ShopProductImage.product_id.in_(product_ids),
            ShopProductImage.is_primary.is_(True),
        )
    )
    return {
        img.product_id: {"id": img.id, "url": img.url, "is_primary": True}
        for img in rows.scalars().all()
    }


async def _get_category_names(
    db: AsyncSession, cat_ids: list[str]
) -> dict[str, str]:
    rows = await db.execute(
        select(ShopCategory.id, ShopCategory.name)
        .where(ShopCategory.id.in_(cat_ids))
    )
    return {r.id: r.name for r in rows.all()}


def _product_to_dict(
    product: ShopProduct,
    images: dict[str, dict],
    cats: dict[str, str],
) -> dict:
    return {
        "id": product.id,
        "category_id": product.category_id,
        "category_name": cats.get(product.category_id or ""),
        "sku": product.sku,
        "title": product.title,
        "title_en": product.title_en,
        "slug": product.slug,
        "short_description": product.short_description,
        "product_type": product.product_type,
        "price": product.price,
        "pro_price": product.pro_price,
        "compare_at_price": product.compare_at_price,
        "currency": product.currency,
        "stock_quantity": product.stock_quantity,
        "is_active": product.is_active,
        "is_featured": product.is_featured,
        "avg_rating": product.avg_rating,
        "review_count": product.review_count,
        "view_count": product.view_count,
        "purchase_count": product.purchase_count,
        "tags": product.tags or [],
        "images": [images[product.id]]
        if product.id in images
        else [],
        "created_at": str(product.created_at) if product.created_at else None,
    }


async def get_product_by_slug(
    db: AsyncSession, slug: str, user_id: str | None = None
) -> dict | None:
    """Get product detail by slug or id. Tracks view if user_id provided."""
    row = await db.execute(
        select(ShopProduct).where(
            (ShopProduct.slug == slug) | (ShopProduct.id == slug)
        )
    )
    product = row.scalar_one_or_none()
    if not product:
        return None
    await _track_view(db, product.id, user_id)
    imgs = await _get_all_images(db, product.id)
    cat_name = await _get_single_cat_name(db, product.category_id)
    return _product_detail_dict(product, imgs, cat_name)


async def _track_view(
    db: AsyncSession, product_id: str, user_id: str | None
) -> None:
    db.add(ShopProductView(product_id=product_id, user_id=user_id))
    await db.execute(
        update(ShopProduct)
        .where(ShopProduct.id == product_id)
        .values(view_count=ShopProduct.view_count + 1)
    )
    await db.commit()
    if user_id:
        await cache_delete_pattern(f"shop_recent:{user_id}")


async def _get_all_images(db: AsyncSession, product_id: str) -> list[dict]:
    rows = await db.execute(
        select(ShopProductImage)
        .where(ShopProductImage.product_id == product_id)
        .order_by(ShopProductImage.sort_order)
    )
    return [
        {"id": i.id, "url": i.url, "alt_text": i.alt_text,
         "sort_order": i.sort_order, "is_primary": i.is_primary}
        for i in rows.scalars().all()
    ]


async def _get_single_cat_name(db: AsyncSession, cat_id: str | None) -> str | None:
    if not cat_id:
        return None
    row = await db.execute(
        select(ShopCategory.name).where(ShopCategory.id == cat_id)
    )
    return row.scalar_one_or_none()


def _product_detail_dict(
    p: ShopProduct, images: list[dict], cat_name: str | None
) -> dict:
    return {
        "id": p.id,
        "category_id": p.category_id,
        "category_name": cat_name,
        "sku": p.sku,
        "title": p.title,
        "title_en": p.title_en,
        "slug": p.slug,
        "description": p.description,
        "description_en": p.description_en,
        "short_description": p.short_description,
        "product_type": p.product_type,
        "price": p.price,
        "pro_price": p.pro_price,
        "compare_at_price": p.compare_at_price,
        "currency": p.currency,
        "stock_quantity": p.stock_quantity,
        "is_active": p.is_active,
        "is_featured": p.is_featured,
        "weight_grams": p.weight_grams,
        "dimensions_json": p.dimensions_json,
        "metadata_json": p.metadata_json,
        "avg_rating": p.avg_rating,
        "review_count": p.review_count,
        "view_count": p.view_count,
        "purchase_count": p.purchase_count,
        "tags": p.tags or [],
        "images": images,
        "digital_file_s3_key": p.digital_file_s3_key,
        "preview_file_url": _build_preview_url(p.preview_file_s3_key),
        "created_at": str(p.created_at) if p.created_at else None,
    }


def _build_preview_url(s3_key: str | None) -> str | None:
    if not s3_key:
        return None
    from app.config import settings
    if settings.s3_public_url:
        return f"{settings.s3_public_url}/{s3_key}"
    return s3_key


async def get_featured_products(db: AsyncSession, limit: int = 12) -> list[dict]:
    rows = await db.execute(
        select(ShopProduct)
        .where(ShopProduct.is_active.is_(True), ShopProduct.is_featured.is_(True))
        .order_by(ShopProduct.created_at.desc())
        .limit(limit)
    )
    return await _enrich_products(db, rows.scalars().all())


async def get_new_products(db: AsyncSession, limit: int = 12) -> list[dict]:
    year_text = ShopProduct.metadata_json["year"].as_string()
    year_num = cast(func.substring(year_text, r"\d{4}"), Integer)
    rows = await db.execute(
        select(ShopProduct)
        .where(ShopProduct.is_active.is_(True))
        .order_by(year_num.desc().nullslast(), ShopProduct.created_at.desc())
        .limit(limit)
    )
    return await _enrich_products(db, rows.scalars().all())


async def record_price_change(
    db: AsyncSession, product_id: str, old_price: int, new_price: int
) -> None:
    if old_price != new_price:
        db.add(ShopPriceHistory(
            product_id=product_id, old_price=old_price, new_price=new_price
        ))
        await db.commit()


async def invalidate_category_cache() -> None:
    await cache_delete_pattern("shop:categories*")
