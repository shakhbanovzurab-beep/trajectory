"""Shop cart service."""

from __future__ import annotations

import logging

from sqlalchemy import select, delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.shop import ShopCartItem, ShopProduct, ShopProductImage
from app.services.shop_catalog_service import effective_price

logger = logging.getLogger(__name__)


async def get_cart(
    db: AsyncSession, user_id: str, *, is_pro: bool = False,
) -> dict:
    """Return full cart with product details."""
    rows = await db.execute(
        select(ShopCartItem).where(ShopCartItem.user_id == user_id)
    )
    items = rows.scalars().all()
    if not items:
        return {"items": [], "subtotal": 0, "item_count": 0}
    product_ids = [i.product_id for i in items]
    products = await _get_products_map(db, product_ids)
    images = await _get_images_map(db, product_ids)
    cart_items = []
    subtotal = 0
    for item in items:
        product = products.get(item.product_id)
        if not product or not product.is_active:
            continue
        unit = effective_price(product, is_pro=is_pro)
        total = unit * item.quantity
        subtotal += total
        cart_items.append(_build_cart_item(item, product, images, total, unit))
    return {"items": cart_items, "subtotal": subtotal, "item_count": len(cart_items)}


def _build_cart_item(
    item: ShopCartItem, product: ShopProduct,
    images: dict[str, str], total: int, unit_price: int,
) -> dict:
    return {
        "id": item.id,
        "product_id": product.id,
        "product_title": product.title,
        "product_slug": product.slug,
        "product_price": unit_price,
        "product_image_url": images.get(product.id),
        "quantity": item.quantity,
        "total": total,
    }


async def _get_products_map(
    db: AsyncSession, product_ids: list[str]
) -> dict[str, ShopProduct]:
    rows = await db.execute(
        select(ShopProduct).where(ShopProduct.id.in_(product_ids))
    )
    return {p.id: p for p in rows.scalars().all()}


async def _get_images_map(
    db: AsyncSession, product_ids: list[str]
) -> dict[str, str]:
    rows = await db.execute(
        select(ShopProductImage).where(
            ShopProductImage.product_id.in_(product_ids),
            ShopProductImage.is_primary.is_(True),
        )
    )
    return {img.product_id: img.url for img in rows.scalars().all()}


async def add_to_cart(
    db: AsyncSession, user_id: str, product_id: str,
    quantity: int = 1, *, is_pro: bool = False,
) -> dict:
    """Add product to cart or increment quantity if already there."""
    row = await db.execute(
        select(ShopCartItem).where(
            ShopCartItem.user_id == user_id,
            ShopCartItem.product_id == product_id,
        )
    )
    existing = row.scalar_one_or_none()
    if existing:
        existing.quantity = min(existing.quantity + quantity, 99)
    else:
        db.add(ShopCartItem(
            user_id=user_id, product_id=product_id, quantity=quantity,
        ))
    await db.commit()
    return await get_cart(db, user_id, is_pro=is_pro)


async def update_cart_item(
    db: AsyncSession, user_id: str, item_id: int, quantity: int,
    *, is_pro: bool = False,
) -> dict:
    """Update cart item quantity."""
    row = await db.execute(
        select(ShopCartItem).where(
            ShopCartItem.id == item_id, ShopCartItem.user_id == user_id,
        )
    )
    item = row.scalar_one_or_none()
    if item:
        item.quantity = quantity
        await db.commit()
    return await get_cart(db, user_id, is_pro=is_pro)


async def remove_from_cart(
    db: AsyncSession, user_id: str, item_id: int
) -> None:
    await db.execute(
        delete(ShopCartItem).where(
            ShopCartItem.id == item_id, ShopCartItem.user_id == user_id,
        )
    )
    await db.commit()


async def clear_cart(db: AsyncSession, user_id: str) -> None:
    await db.execute(
        delete(ShopCartItem).where(ShopCartItem.user_id == user_id)
    )
    await db.commit()


async def validate_cart_stock(db: AsyncSession, user_id: str) -> list[str]:
    """Return list of warning messages for out-of-stock items."""
    cart = await get_cart(db, user_id)
    warnings: list[str] = []
    for item in cart["items"]:
        product_row = await db.execute(
            select(ShopProduct).where(ShopProduct.id == item["product_id"])
        )
        product = product_row.scalar_one_or_none()
        if not product:
            warnings.append(f"Product '{item['product_title']}' no longer available")
        elif product.product_type != "digital" and product.stock_quantity < item["quantity"]:
            warnings.append(
                f"'{product.title}': only {product.stock_quantity} left"
            )
    return warnings
