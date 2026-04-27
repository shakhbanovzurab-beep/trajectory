"""Public LMS catalog endpoints: list + detail. Runtime endpoints are in
lms_runtime.py (authenticated)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.services.auth_service import check_is_pro, get_optional_user
from app.services.lms_course_service import (
    build_course_tree, get_course_by_slug, get_enrollment, list_published_courses,
)

router = APIRouter(prefix="/learn", tags=["learn"])


@router.get("/catalog")
async def get_catalog(
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    return await list_published_courses(db)


@router.get("/courses/{slug}")
async def get_course_detail(
    slug: str,
    user: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    course = await get_course_by_slug(db, slug)
    enrollment_id: int | None = None
    has_access = False
    if user is not None:
        enrollment = await get_enrollment(db, user.id, course.id)
        enrollment_id = enrollment.id if enrollment else None
        has_access = check_is_pro(user) or not course.is_pro_only
    tree = await build_course_tree(db, course, enrollment_id)
    tree["has_access"] = has_access
    tree["authenticated"] = user is not None
    return tree
