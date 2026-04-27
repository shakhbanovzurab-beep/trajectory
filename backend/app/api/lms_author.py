"""Author (course builder) API. Authors edit only their own courses;
admins can edit any course."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.lms import (
    CourseCreate, CourseUpdate, LessonCreate, LessonUpdate,
    ModuleCreate, ModuleUpdate, StepCreate, StepUpdate,
)
from app.services.auth_service import get_current_user
from app.services.lms_author_service import (
    all_courses_for_admin, assert_author_access, create_course, create_lesson,
    create_module, create_step, delete_course, delete_lesson, delete_module,
    delete_step, load_lesson, load_module, update_course, update_lesson,
    update_module, update_step,
)
from app.services.lms_course_service import (
    build_course_tree, get_course_by_id, get_course_by_slug,
)
from app.services.lms_progress_service import get_step_or_404

router = APIRouter(prefix="/learn/author", tags=["learn-author"])


def _course_summary(course) -> dict[str, Any]:
    return {
        "id": course.id, "slug": course.slug, "title": course.title,
        "status": course.status, "is_pro_only": course.is_pro_only,
        "difficulty": course.difficulty, "duration_hours": course.duration_hours,
    }


@router.get("/courses")
async def my_authored_courses(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    if user.is_admin:
        return await all_courses_for_admin(db)
    from sqlalchemy import select

    from app.models.lms import LMSCourse, LMSCourseAuthor

    r = await db.execute(
        select(LMSCourse)
        .join(LMSCourseAuthor, LMSCourseAuthor.course_id == LMSCourse.id)
        .where(LMSCourseAuthor.user_id == user.id)
        .order_by(LMSCourse.sort_order, LMSCourse.id),
    )
    return [_course_summary(c) for c in r.scalars().all()]


@router.post("/courses")
async def create_new_course(
    payload: CourseCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    course = await create_course(db, payload, user)
    return _course_summary(course)


@router.get("/courses/{slug}/tree")
async def get_authoring_tree(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    course = await get_course_by_slug(db, slug)
    await assert_author_access(db, user, course)
    return await build_course_tree(db, course, None)


@router.patch("/courses/{course_id}")
async def patch_course(
    course_id: int,
    payload: CourseUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    course = await get_course_by_id(db, course_id)
    await assert_author_access(db, user, course)
    updated = await update_course(db, course, payload)
    return _course_summary(updated)


@router.post("/courses/{course_id}/modules")
async def add_module(
    course_id: int,
    payload: ModuleCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    course = await get_course_by_id(db, course_id)
    await assert_author_access(db, user, course)
    module = await create_module(db, course, payload)
    return {"id": module.id, "slug": module.slug, "title": module.title}


@router.patch("/modules/{module_id}")
async def patch_module(
    module_id: int,
    payload: ModuleUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    module = await load_module(db, module_id)
    course = await get_course_by_id(db, module.course_id)
    await assert_author_access(db, user, course)
    updated = await update_module(db, module, payload)
    return {
        "id": updated.id, "slug": updated.slug,
        "title": updated.title, "sort_order": updated.sort_order,
    }


@router.patch("/lessons/{lesson_id}")
async def patch_lesson(
    lesson_id: int,
    payload: LessonUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    lesson = await load_lesson(db, lesson_id)
    module = await load_module(db, lesson.module_id)
    course = await get_course_by_id(db, module.course_id)
    await assert_author_access(db, user, course)
    updated = await update_lesson(db, lesson, payload)
    return {
        "id": updated.id, "slug": updated.slug,
        "title": updated.title, "sort_order": updated.sort_order,
    }


@router.post("/modules/{module_id}/lessons")
async def add_lesson(
    module_id: int,
    payload: LessonCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    module = await load_module(db, module_id)
    course = await get_course_by_id(db, module.course_id)
    await assert_author_access(db, user, course)
    lesson = await create_lesson(db, module, payload)
    return {"id": lesson.id, "slug": lesson.slug, "title": lesson.title}


@router.post("/lessons/{lesson_id}/steps")
async def add_step(
    lesson_id: int,
    payload: StepCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    lesson = await load_lesson(db, lesson_id)
    module = await load_module(db, lesson.module_id)
    course = await get_course_by_id(db, module.course_id)
    await assert_author_access(db, user, course)
    step = await create_step(db, lesson, payload)
    return {"id": step.id, "slug": step.slug, "step_type": step.step_type}


async def _ensure_step_author(
    db: AsyncSession, user: User, step_id: int,
):
    step = await get_step_or_404(db, step_id)
    lesson = await load_lesson(db, step.lesson_id)
    module = await load_module(db, lesson.module_id)
    course = await get_course_by_id(db, module.course_id)
    await assert_author_access(db, user, course)
    return step


@router.patch("/steps/{step_id}")
async def patch_step(
    step_id: int,
    payload: StepUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    step = await _ensure_step_author(db, user, step_id)
    updated = await update_step(db, step, payload)
    return {
        "id": updated.id, "slug": updated.slug, "title": updated.title,
        "step_type": updated.step_type, "content": dict(updated.content or {}),
    }


@router.delete("/steps/{step_id}")
async def remove_step(
    step_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    step = await _ensure_step_author(db, user, step_id)
    await delete_step(db, step)
    return {"deleted": step_id}


@router.delete("/lessons/{lesson_id}")
async def remove_lesson(
    lesson_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    lesson = await load_lesson(db, lesson_id)
    module = await load_module(db, lesson.module_id)
    course = await get_course_by_id(db, module.course_id)
    await assert_author_access(db, user, course)
    await delete_lesson(db, lesson)
    return {"deleted": lesson_id}


@router.delete("/courses/{course_id}")
async def remove_course(
    course_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    course = await get_course_by_id(db, course_id)
    await assert_author_access(db, user, course)
    await delete_course(db, course)
    return {"deleted": course_id}


@router.delete("/modules/{module_id}")
async def remove_module(
    module_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    module = await load_module(db, module_id)
    course = await get_course_by_id(db, module.course_id)
    await assert_author_access(db, user, course)
    await delete_module(db, module)
    return {"deleted": module_id}
