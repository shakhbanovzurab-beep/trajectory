"""Shop review endpoints (any authenticated user)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.shop import ReviewCreate, ReviewListResponse, ReviewUpdate
from app.services.auth_service import get_current_user, get_optional_user
from app.services.shop_review_service import (
    create_review,
    delete_review,
    list_reviews,
    update_review,
    vote_review,
)

router = APIRouter(prefix="/shop", tags=["shop-reviews"])


@router.get("/products/{slug}/reviews", response_model=ReviewListResponse)
async def get_reviews(
    slug: str,
    sort: str = "newest",
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=10, ge=1, le=50),
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.services.shop_catalog_service import get_product_by_slug
    product = await get_product_by_slug(db, slug)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    data, total = await list_reviews(db, product["id"], sort, page, limit)
    return {"data": data, "total": total, "page": page, "limit": limit}


@router.post("/products/{slug}/reviews")
async def post_review(
    slug: str,
    req: ReviewCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.services.shop_catalog_service import get_product_by_slug
    product = await get_product_by_slug(db, slug)
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    result = await create_review(
        db, user.id, product["id"], req.rating, req.title, req.text,
    )
    if not result:
        raise HTTPException(status_code=409, detail="Already reviewed")
    return result


@router.patch("/reviews/{review_id}")
async def edit_review(
    review_id: int,
    req: ReviewUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    result = await update_review(
        db, user.id, review_id, req.rating, req.title, req.text,
    )
    if not result:
        raise HTTPException(status_code=404, detail="Review not found")
    return result


@router.delete("/reviews/{review_id}")
async def remove_review(
    review_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    ok = await delete_review(db, user.id, review_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Review not found")
    return {"ok": True}


@router.post("/reviews/{review_id}/helpful")
async def review_helpful(
    review_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    return await vote_review(db, review_id, user.id, vote=1)


@router.post("/reviews/{review_id}/unhelpful")
async def review_unhelpful(
    review_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    return await vote_review(db, review_id, user.id, vote=-1)
