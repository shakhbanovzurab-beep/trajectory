"""Course-builder services: course/module/lesson/step CRUD for authors/admins.

Access model: admins may edit any course; non-admin users may edit only
courses where they are listed in lms_course_authors.
"""

from __future__ import annotations

from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.lms import (
    LMSCourse, LMSCourseAuthor, LMSLesson, LMSModule, LMSStep,
)
from app.models.user import User
from app.schemas.lms import (
    COURSE_STATUSES, STEP_TYPES,
    CourseCreate, CourseUpdate,
    LessonCreate, LessonUpdate, ModuleCreate, ModuleUpdate,
    StepCreate, StepUpdate,
)


async def assert_author_access(
    db: AsyncSession, user: User, course: LMSCourse,
) -> None:
    if user.is_admin:
        return
    r = await db.execute(
        select(LMSCourseAuthor).where(
            LMSCourseAuthor.course_id == course.id,
            LMSCourseAuthor.user_id == user.id,
        ),
    )
    if r.scalar_one_or_none() is None:
        raise HTTPException(status_code=403, detail="Нет прав на этот курс")


async def _slug_taken(db: AsyncSession, slug: str) -> bool:
    r = await db.execute(select(LMSCourse.id).where(LMSCourse.slug == slug))
    return r.scalar_one_or_none() is not None


async def create_course(
    db: AsyncSession, data: CourseCreate, author: User,
) -> LMSCourse:
    if await _slug_taken(db, data.slug):
        raise HTTPException(status_code=409, detail="Slug занят")
    course = LMSCourse(
        slug=data.slug,
        title=data.title,
        subtitle=data.subtitle,
        description=data.description,
        cover_url=data.cover_url,
        tags=list(data.tags),
        difficulty=data.difficulty,
        duration_hours=data.duration_hours,
        is_pro_only=data.is_pro_only,
        created_by=author.id,
    )
    db.add(course)
    await db.flush()
    db.add(LMSCourseAuthor(course_id=course.id, user_id=author.id, role="owner"))
    await db.commit()
    await db.refresh(course)
    return course


def _apply_course_patch(course: LMSCourse, patch: CourseUpdate) -> None:
    if patch.title is not None:
        course.title = patch.title
    if patch.subtitle is not None:
        course.subtitle = patch.subtitle
    if patch.description is not None:
        course.description = patch.description
    if patch.cover_url is not None:
        course.cover_url = patch.cover_url
    if patch.tags is not None:
        course.tags = list(patch.tags)
    if patch.difficulty is not None:
        course.difficulty = patch.difficulty
    if patch.duration_hours is not None:
        course.duration_hours = patch.duration_hours
    if patch.is_pro_only is not None:
        course.is_pro_only = patch.is_pro_only
    if patch.status is not None:
        if patch.status not in COURSE_STATUSES:
            raise HTTPException(status_code=400, detail="Недопустимый статус")
        course.status = patch.status
        if patch.status == "published" and course.published_at is None:
            from datetime import datetime, timezone
            course.published_at = datetime.now(timezone.utc).replace(tzinfo=None)


async def update_course(
    db: AsyncSession, course: LMSCourse, patch: CourseUpdate,
) -> LMSCourse:
    _apply_course_patch(course, patch)
    await db.commit()
    await db.refresh(course)
    return course


async def create_module(
    db: AsyncSession, course: LMSCourse, data: ModuleCreate,
) -> LMSModule:
    module = LMSModule(
        course_id=course.id,
        slug=data.slug,
        title=data.title,
        description=data.description,
        sort_order=data.sort_order,
    )
    db.add(module)
    try:
        await db.commit()
    except Exception as exc:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Дубль slug модуля") from exc
    await db.refresh(module)
    return module


async def create_lesson(
    db: AsyncSession, module: LMSModule, data: LessonCreate,
) -> LMSLesson:
    lesson = LMSLesson(
        module_id=module.id,
        slug=data.slug,
        title=data.title,
        summary=data.summary,
        sort_order=data.sort_order,
    )
    db.add(lesson)
    try:
        await db.commit()
    except Exception as exc:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Дубль slug урока") from exc
    await db.refresh(lesson)
    return lesson


def _validate_step_type(step_type: str) -> None:
    if step_type not in STEP_TYPES:
        raise HTTPException(status_code=400, detail=f"Неизвестный step_type: {step_type}")


async def create_step(
    db: AsyncSession, lesson: LMSLesson, data: StepCreate,
) -> LMSStep:
    _validate_step_type(data.step_type)
    step = LMSStep(
        lesson_id=lesson.id,
        slug=data.slug,
        title=data.title,
        step_type=data.step_type,
        content=dict(data.content or {}),
        sort_order=data.sort_order,
        xp_reward=data.xp_reward,
        estimated_minutes=data.estimated_minutes,
        is_graded=data.is_graded,
        requires_mentor=data.requires_mentor,
    )
    db.add(step)
    try:
        await db.commit()
    except Exception as exc:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Дубль slug шага") from exc
    await db.refresh(step)
    return step


def _apply_step_patch(step: LMSStep, patch: StepUpdate) -> None:
    if patch.title is not None:
        step.title = patch.title
    if patch.content is not None:
        step.content = dict(patch.content)
    if patch.sort_order is not None:
        step.sort_order = patch.sort_order
    if patch.xp_reward is not None:
        step.xp_reward = patch.xp_reward
    if patch.estimated_minutes is not None:
        step.estimated_minutes = patch.estimated_minutes
    if patch.is_graded is not None:
        step.is_graded = patch.is_graded
    if patch.requires_mentor is not None:
        step.requires_mentor = patch.requires_mentor


async def update_step(
    db: AsyncSession, step: LMSStep, patch: StepUpdate,
) -> LMSStep:
    _apply_step_patch(step, patch)
    await db.commit()
    await db.refresh(step)
    return step


def _apply_module_patch(module: LMSModule, patch: ModuleUpdate) -> None:
    if patch.title is not None:
        module.title = patch.title
    if patch.description is not None:
        module.description = patch.description
    if patch.sort_order is not None:
        module.sort_order = patch.sort_order


async def update_module(
    db: AsyncSession, module: LMSModule, patch: ModuleUpdate,
) -> LMSModule:
    _apply_module_patch(module, patch)
    await db.commit()
    await db.refresh(module)
    return module


def _apply_lesson_patch(lesson: LMSLesson, patch: LessonUpdate) -> None:
    if patch.title is not None:
        lesson.title = patch.title
    if patch.summary is not None:
        lesson.summary = patch.summary
    if patch.sort_order is not None:
        lesson.sort_order = patch.sort_order


async def update_lesson(
    db: AsyncSession, lesson: LMSLesson, patch: LessonUpdate,
) -> LMSLesson:
    _apply_lesson_patch(lesson, patch)
    await db.commit()
    await db.refresh(lesson)
    return lesson


async def delete_step(db: AsyncSession, step: LMSStep) -> None:
    await db.delete(step)
    await db.commit()


async def delete_lesson(db: AsyncSession, lesson: LMSLesson) -> None:
    await db.delete(lesson)
    await db.commit()


async def delete_module(db: AsyncSession, module: LMSModule) -> None:
    await db.delete(module)
    await db.commit()


async def delete_course(db: AsyncSession, course: LMSCourse) -> None:
    """Hard-delete a course. Enrollments / modules / lessons / steps / progress
    cascade via FK ondelete="CASCADE"."""
    await db.delete(course)
    await db.commit()


async def load_module(db: AsyncSession, module_id: int) -> LMSModule:
    r = await db.execute(select(LMSModule).where(LMSModule.id == module_id))
    module = r.scalar_one_or_none()
    if not module:
        raise HTTPException(status_code=404, detail="Модуль не найден")
    return module


async def load_lesson(db: AsyncSession, lesson_id: int) -> LMSLesson:
    r = await db.execute(select(LMSLesson).where(LMSLesson.id == lesson_id))
    lesson = r.scalar_one_or_none()
    if not lesson:
        raise HTTPException(status_code=404, detail="Урок не найден")
    return lesson


async def all_courses_for_admin(db: AsyncSession) -> list[dict[str, Any]]:
    r = await db.execute(
        select(LMSCourse).order_by(LMSCourse.sort_order, LMSCourse.id),
    )
    out: list[dict[str, Any]] = []
    for course in r.scalars().all():
        out.append({
            "id": course.id,
            "slug": course.slug,
            "title": course.title,
            "status": course.status,
            "is_pro_only": course.is_pro_only,
            "duration_hours": course.duration_hours,
            "difficulty": course.difficulty,
            "updated_at": course.updated_at,
            "published_at": course.published_at,
        })
    return out
