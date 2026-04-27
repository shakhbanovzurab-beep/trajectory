"""Admin company reviews endpoints."""

import asyncio
import json

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from sqlalchemy import delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.utils.sql import escape_like
from app.api.admin_review_helpers import (
    ADMIN_IMPORT_USER_ID,
    ensure_import_user,
    process_one_review,
)
from app.database import get_db
from app.models.company_review import CompanyReview
from app.models.user import User
from app.services.auth_service import get_admin_user
from app.services.cache_service import cache_delete_pattern

router = APIRouter(prefix="/admin", tags=["admin-reviews"])


@router.post("/company-reviews/upload")
async def upload_company_reviews(
    file: UploadFile = File(...),
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Upload company reviews from a JSON file."""
    if not file.filename or not file.filename.endswith(".json"):
        raise HTTPException(400, "Файл должен быть в формате JSON")

    try:
        content = await file.read()
        data = json.loads(content.decode("utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise HTTPException(
            400, f"Ошибка чтения JSON: {exc}",
        ) from exc

    if not isinstance(data, list):
        raise HTTPException(
            400, "JSON должен содержать массив отзывов",
        )

    await ensure_import_user(db)

    sem = asyncio.Semaphore(5)

    async def _safe_process(entry: dict, idx: int) -> tuple:
        async with sem:
            try:
                fields = await process_one_review(entry, idx)
                return (idx, fields, None)
            except Exception as exc:
                return (idx, None, str(exc))

    tasks = [
        _safe_process(entry, i)
        for i, entry in enumerate(data)
    ]
    results = await asyncio.gather(*tasks)

    imported = 0
    skipped = 0
    errors_list: list[str] = []

    for idx, fields, err in results:
        if err:
            errors_list.append(f"#{idx + 1}: {err}")
            skipped += 1
        elif fields is None:
            skipped += 1
        else:
            review = CompanyReview(
                user_id=ADMIN_IMPORT_USER_ID, **fields,
            )
            db.add(review)
            imported += 1

    await db.commit()
    await cache_delete_pattern("analytics:*")

    return {
        "imported": imported,
        "skipped": skipped,
        "errors": errors_list[:20],
        "total_in_file": len(data),
    }


@router.get("/company-reviews")
async def list_company_reviews(
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=200),
    search: str = Query(""),
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """List all company reviews for admin."""
    q = select(CompanyReview)
    count_q = select(func.count()).select_from(CompanyReview)

    if search:
        flt = or_(
            CompanyReview.company_name.ilike(f"%{escape_like(search)}%"),
            CompanyReview.job_title.ilike(f"%{escape_like(search)}%"),
        )
        q = q.where(flt)
        count_q = count_q.where(flt)

    total = (await db.execute(count_q)).scalar() or 0
    q = q.order_by(CompanyReview.created_at.desc())
    q = q.offset((page - 1) * limit).limit(limit)

    result = await db.execute(q)
    reviews = result.scalars().all()

    return {
        "data": [
            {
                "id": r.id,
                "company_name": r.company_name,
                "job_title": r.job_title,
                "quality_score": r.quality_score,
                "is_valid": r.is_valid,
                "user_id": r.user_id,
                "metrics": r.metrics,
                "answers_count": len(r.answers) if r.answers else 0,
                "created_at": (
                    r.created_at.isoformat() if r.created_at else None
                ),
            }
            for r in reviews
        ],
        "total": total,
    }


@router.get("/company-reviews/stats")
async def company_reviews_stats(
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Get review statistics for admin dashboard."""
    total = (await db.execute(
        select(func.count()).select_from(CompanyReview)
    )).scalar() or 0

    valid = (await db.execute(
        select(func.count()).select_from(CompanyReview)
        .where(CompanyReview.is_valid == True)
    )).scalar() or 0

    imported = (await db.execute(
        select(func.count()).select_from(CompanyReview)
        .where(CompanyReview.user_id == ADMIN_IMPORT_USER_ID)
    )).scalar() or 0

    companies = (await db.execute(
        select(
            func.count(
                func.distinct(
                    CompanyReview.company_name_normalized,
                ),
            ),
        )
    )).scalar() or 0

    return {
        "total_reviews": total,
        "valid_reviews": valid,
        "imported_reviews": imported,
        "unique_companies": companies,
    }


@router.delete("/company-reviews/{review_id}")
async def admin_delete_review(
    review_id: int,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete a company review."""
    result = await db.execute(
        select(CompanyReview).where(CompanyReview.id == review_id)
    )
    review = result.scalar_one_or_none()
    if not review:
        raise HTTPException(404, "Отзыв не найден")
    await db.delete(review)
    await db.commit()
    await cache_delete_pattern("analytics:*")
    return {"ok": True}


@router.delete("/company-reviews")
async def admin_clear_imported_reviews(
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete all admin-imported reviews."""
    result = await db.execute(
        delete(CompanyReview).where(
            CompanyReview.user_id == ADMIN_IMPORT_USER_ID,
        )
    )
    await db.commit()
    await cache_delete_pattern("analytics:*")
    return {"deleted": result.rowcount}
