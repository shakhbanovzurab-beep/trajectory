"""Helpers that seed rows for integration tests.

Kept deliberately small: tests call `make_user`/`make_product` with the DB
session and get a committed row. factory_boy would add a layer of magic
that would be tripped up by AsyncSession anyway.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from faker import Faker

from sqlalchemy import select

from app.models.shop import ShopCategory, ShopProduct
from app.models.user import User
from app.services.auth_service import hash_password

fake = Faker()


def _unique_email(prefix: str = "u") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}@test.local"


async def _ensure_category(db) -> ShopCategory:
    """Return a shared 'Test' category, created on first call."""
    slug = "test-category"
    row = await db.execute(select(ShopCategory).where(ShopCategory.slug == slug))
    existing = row.scalar_one_or_none()
    if existing:
        return existing
    cat = ShopCategory(id=str(uuid.uuid4()), name="Test", slug=slug, is_active=True)
    db.add(cat)
    await db.commit()
    await db.refresh(cat)
    return cat


async def make_user(
    db,
    *,
    email: str | None = None,
    password: str = "TestPass1234!",
    is_pro: bool = False,
    is_admin: bool = False,
    is_employer: bool = False,
    is_blocked: bool = False,
    verified: bool = True,
) -> User:
    user = User(
        id=str(uuid.uuid4()),
        email=email or _unique_email("user"),
        hashed_password=hash_password(password),
        name=fake.name(),
        is_verified=verified,
        is_admin=is_admin,
        is_employer=is_employer,
        is_blocked=is_blocked,
        subscription_plan="pro" if is_pro else "free",
        # `users.pro_until` is TIMESTAMP WITHOUT TIME ZONE, so we store naive UTC.
        pro_until=(
            datetime.now(timezone.utc).replace(tzinfo=None) + timedelta(days=30)
        ) if is_pro else None,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


async def make_product(
    db,
    *,
    price: int = 1000,
    stock: int = 10,
    product_type: str = "physical",
    title: str | None = None,
) -> ShopProduct:
    cat = await _ensure_category(db)
    product = ShopProduct(
        id=str(uuid.uuid4()),
        category_id=cat.id,
        sku=f"SKU-{uuid.uuid4().hex[:10].upper()}",
        title=title or f"Test product {uuid.uuid4().hex[:6]}",
        slug=f"p-{uuid.uuid4().hex[:10]}",
        description="test",
        price=price,
        stock_quantity=stock,
        product_type=product_type,
        is_active=True,
    )
    db.add(product)
    await db.commit()
    await db.refresh(product)
    return product
