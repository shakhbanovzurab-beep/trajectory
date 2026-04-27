"""Shop recommendation endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.services.auth_service import get_current_user
from app.services.shop_recommendation_service import (
    get_also_bought,
    get_personalized_recommendations,
    get_recently_viewed,
    get_related_products,
    get_trending_products,
)

router = APIRouter(prefix="/shop", tags=["shop-recommendations"])


@router.get("/recommendations")
async def recommendations(
    limit: int = Query(12, ge=1, le=50),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    return await get_personalized_recommendations(db, user.id, limit)


@router.get("/recently-viewed")
async def recently_viewed(
    limit: int = Query(12, ge=1, le=50),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    return await get_recently_viewed(db, user.id, limit)


@router.get("/trending")
async def trending(
    limit: int = Query(12, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    return await get_trending_products(db, limit)


@router.get("/products/{slug}/related")
async def related(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    product = await _resolve_product(db, slug)
    return await get_related_products(db, product["id"])


@router.get("/products/{slug}/also-bought")
async def also_bought(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    product = await _resolve_product(db, slug)
    return await get_also_bought(db, product["id"])


async def _resolve_product(db: AsyncSession, slug: str) -> dict:
    from app.services.shop_catalog_service import get_product_by_slug

    product = await get_product_by_slug(db, slug)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    return product
