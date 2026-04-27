"""Shop review service."""

from __future__ import annotations

from sqlalchemy import select, func, update, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.shop import ShopProductReview, ShopProduct, ShopOrderItem, ShopReviewVote


async def list_reviews(
    db: AsyncSession,
    product_id: str,
    sort: str = "newest",
    page: int = 1,
    limit: int = 10,
) -> tuple[list[dict], int]:
    conditions = [
        ShopProductReview.product_id == product_id,
        ShopProductReview.is_approved.is_(True),
    ]
    total_q = await db.execute(
        select(func.count()).select_from(ShopProductReview)
        .where(and_(*conditions))
    )
    total = total_q.scalar() or 0
    stmt = select(ShopProductReview).where(and_(*conditions))
    if sort == "helpful":
        stmt = stmt.order_by(ShopProductReview.helpful_count.desc())
    elif sort == "rating_high":
        stmt = stmt.order_by(ShopProductReview.rating.desc())
    elif sort == "rating_low":
        stmt = stmt.order_by(ShopProductReview.rating.asc())
    else:
        stmt = stmt.order_by(ShopProductReview.created_at.desc())
    rows = await db.execute(stmt.offset((page - 1) * limit).limit(limit))
    reviews = [_review_to_dict(r) for r in rows.scalars().all()]
    return reviews, total


def _review_to_dict(r: ShopProductReview) -> dict:
    return {
        "id": r.id,
        "product_id": r.product_id,
        "user_id": r.user_id,
        "rating": r.rating,
        "title": r.title,
        "text": r.text,
        "is_verified_purchase": r.is_verified_purchase,
        "helpful_count": r.helpful_count,
        "unhelpful_count": r.unhelpful_count,
        "created_at": str(r.created_at) if r.created_at else None,
    }


async def create_review(
    db: AsyncSession,
    user_id: str,
    product_id: str,
    rating: int,
    title: str | None = None,
    text: str | None = None,
) -> dict | None:
    """Create a review. User must have purchased the product."""
    existing = await db.execute(
        select(ShopProductReview).where(
            ShopProductReview.product_id == product_id,
            ShopProductReview.user_id == user_id,
        )
    )
    if existing.scalar_one_or_none():
        return None  # already reviewed
    is_verified = await _has_purchased(db, user_id, product_id)
    review = ShopProductReview(
        product_id=product_id,
        user_id=user_id,
        rating=rating,
        title=title,
        text=text,
        is_verified_purchase=is_verified,
    )
    db.add(review)
    await db.commit()
    await db.refresh(review)
    await _update_product_rating(db, product_id)
    return _review_to_dict(review)


async def _has_purchased(
    db: AsyncSession, user_id: str, product_id: str
) -> bool:
    from app.models.shop import ShopOrder
    row = await db.execute(
        select(ShopOrderItem.id)
        .join(ShopOrder, ShopOrderItem.order_id == ShopOrder.id)
        .where(
            ShopOrder.user_id == user_id,
            ShopOrderItem.product_id == product_id,
            ShopOrder.payment_status == "paid",
        )
        .limit(1)
    )
    return row.scalar_one_or_none() is not None


async def update_review(
    db: AsyncSession,
    user_id: str,
    review_id: int,
    rating: int | None = None,
    title: str | None = None,
    text: str | None = None,
) -> dict | None:
    row = await db.execute(
        select(ShopProductReview).where(
            ShopProductReview.id == review_id,
            ShopProductReview.user_id == user_id,
        )
    )
    review = row.scalar_one_or_none()
    if not review:
        return None
    if rating is not None:
        review.rating = rating
    if title is not None:
        review.title = title
    if text is not None:
        review.text = text
    await db.commit()
    await _update_product_rating(db, review.product_id)
    return _review_to_dict(review)


async def delete_review(
    db: AsyncSession, user_id: str, review_id: int
) -> bool:
    row = await db.execute(
        select(ShopProductReview).where(
            ShopProductReview.id == review_id,
            ShopProductReview.user_id == user_id,
        )
    )
    review = row.scalar_one_or_none()
    if not review:
        return False
    product_id = review.product_id
    await db.delete(review)
    await db.commit()
    await _update_product_rating(db, product_id)
    return True


async def vote_review(
    db: AsyncSession, review_id: int, user_id: str, vote: int,
) -> dict:
    """Vote +1 (like) or -1 (dislike). Toggles exclusive."""
    existing = await db.execute(
        select(ShopReviewVote).where(
            ShopReviewVote.review_id == review_id,
            ShopReviewVote.user_id == user_id,
        )
    )
    prev = existing.scalar_one_or_none()
    if prev:
        old_vote = prev.vote
        if old_vote == vote:
            return {"vote": vote}
        await _adjust_counts(db, review_id, old_vote, -1)
        prev.vote = vote
    else:
        db.add(ShopReviewVote(
            review_id=review_id, user_id=user_id, vote=vote,
        ))
    await _adjust_counts(db, review_id, vote, +1)
    await db.commit()
    return {"vote": vote}


async def _adjust_counts(
    db: AsyncSession, review_id: int, vote: int, delta: int,
) -> None:
    col = "helpful_count" if vote == 1 else "unhelpful_count"
    await db.execute(
        update(ShopProductReview)
        .where(ShopProductReview.id == review_id)
        .values(**{col: getattr(ShopProductReview, col) + delta})
    )


async def _update_product_rating(db: AsyncSession, product_id: str) -> None:
    row = await db.execute(
        select(
            func.avg(ShopProductReview.rating),
            func.count(ShopProductReview.id),
        )
        .where(
            ShopProductReview.product_id == product_id,
            ShopProductReview.is_approved.is_(True),
        )
    )
    avg_rating, count = row.one()
    await db.execute(
        update(ShopProduct)
        .where(ShopProduct.id == product_id)
        .values(
            avg_rating=round(float(avg_rating or 0), 2),
            review_count=count or 0,
        )
    )
    await db.commit()
