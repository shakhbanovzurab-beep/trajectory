"""LMS catalog, enrollment, and course-tree services.

Split from lms_progress_service by responsibility: this module answers
"what's in the catalog" and "who's enrolled where"; progress_service
handles the per-step state machine.
"""

from __future__ import annotations

from typing import Any

from fastapi import HTTPException
from sqlalchemy import func as sa_func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.lms import (
    LMSCourse, LMSEnrollment, LMSLesson, LMSModule, LMSProgress, LMSStep,
)


async def _count_steps(db: AsyncSession, course_id: int) -> int:
    result = await db.execute(
        select(sa_func.count(LMSStep.id))
        .join(LMSLesson, LMSStep.lesson_id == LMSLesson.id)
        .join(LMSModule, LMSLesson.module_id == LMSModule.id)
        .where(LMSModule.course_id == course_id),
    )
    return int(result.scalar_one() or 0)


async def _count_modules(db: AsyncSession, course_id: int) -> int:
    result = await db.execute(
        select(sa_func.count(LMSModule.id)).where(LMSModule.course_id == course_id),
    )
    return int(result.scalar_one() or 0)


def _course_to_dict(course: LMSCourse, modules_count: int, steps_count: int) -> dict[str, Any]:
    return {
        "id": course.id,
        "slug": course.slug,
        "title": course.title,
        "subtitle": course.subtitle,
        "description": course.description,
        "cover_url": course.cover_url,
        "tags": list(course.tags or []),
        "difficulty": course.difficulty,
        "duration_hours": course.duration_hours,
        "status": course.status,
        "is_pro_only": course.is_pro_only,
        "modules_count": modules_count,
        "steps_count": steps_count,
        "published_at": course.published_at,
    }


async def list_published_courses(db: AsyncSession) -> list[dict[str, Any]]:
    result = await db.execute(
        select(LMSCourse)
        .where(LMSCourse.status == "published")
        .order_by(LMSCourse.sort_order, LMSCourse.published_at.desc()),
    )
    courses = result.scalars().all()
    out: list[dict[str, Any]] = []
    for course in courses:
        out.append(
            _course_to_dict(
                course,
                await _count_modules(db, course.id),
                await _count_steps(db, course.id),
            ),
        )
    return out


async def get_course_by_slug(db: AsyncSession, slug: str) -> LMSCourse:
    result = await db.execute(select(LMSCourse).where(LMSCourse.slug == slug))
    course = result.scalar_one_or_none()
    if not course:
        raise HTTPException(status_code=404, detail="Курс не найден")
    return course


async def get_course_by_id(db: AsyncSession, course_id: int) -> LMSCourse:
    result = await db.execute(select(LMSCourse).where(LMSCourse.id == course_id))
    course = result.scalar_one_or_none()
    if not course:
        raise HTTPException(status_code=404, detail="Курс не найден")
    return course


async def get_enrollment(
    db: AsyncSession, user_id: str, course_id: int,
) -> LMSEnrollment | None:
    result = await db.execute(
        select(LMSEnrollment).where(
            LMSEnrollment.user_id == user_id,
            LMSEnrollment.course_id == course_id,
        ),
    )
    return result.scalar_one_or_none()


async def enroll_user(
    db: AsyncSession, user_id: str, course: LMSCourse,
) -> LMSEnrollment:
    existing = await get_enrollment(db, user_id, course.id)
    if existing:
        return existing
    if course.status != "published":
        raise HTTPException(status_code=403, detail="Курс ещё не опубликован")
    enrollment = LMSEnrollment(user_id=user_id, course_id=course.id)
    db.add(enrollment)
    await db.commit()
    await db.refresh(enrollment)
    return enrollment


async def _serialize_step(step: LMSStep, progress_row: LMSProgress | None) -> dict[str, Any]:
    return {
        "id": step.id,
        "slug": step.slug,
        "title": step.title,
        "step_type": step.step_type,
        "content": dict(step.content or {}),
        "sort_order": step.sort_order,
        "xp_reward": step.xp_reward,
        "estimated_minutes": step.estimated_minutes,
        "is_graded": step.is_graded,
        "requires_mentor": step.requires_mentor,
        "progress": None if progress_row is None else {
            "state": progress_row.state,
            "score": progress_row.score,
            "attempts": progress_row.attempts,
            "completed_at": progress_row.completed_at,
        },
    }


async def _load_progress_map(
    db: AsyncSession, enrollment_id: int | None,
) -> dict[int, LMSProgress]:
    if enrollment_id is None:
        return {}
    rows = await db.execute(
        select(LMSProgress).where(LMSProgress.enrollment_id == enrollment_id),
    )
    return {p.step_id: p for p in rows.scalars().all()}


async def _load_modules_with_children(
    db: AsyncSession, course_id: int,
) -> list[LMSModule]:
    r = await db.execute(
        select(LMSModule)
        .where(LMSModule.course_id == course_id)
        .order_by(LMSModule.sort_order, LMSModule.id),
    )
    return list(r.scalars().all())


async def _lessons_for_module(db: AsyncSession, module_id: int) -> list[LMSLesson]:
    r = await db.execute(
        select(LMSLesson)
        .where(LMSLesson.module_id == module_id)
        .order_by(LMSLesson.sort_order, LMSLesson.id),
    )
    return list(r.scalars().all())


async def _steps_for_lesson(db: AsyncSession, lesson_id: int) -> list[LMSStep]:
    r = await db.execute(
        select(LMSStep)
        .where(LMSStep.lesson_id == lesson_id)
        .order_by(LMSStep.sort_order, LMSStep.id),
    )
    return list(r.scalars().all())


async def build_course_tree(
    db: AsyncSession, course: LMSCourse, enrollment_id: int | None,
) -> dict[str, Any]:
    progress_map = await _load_progress_map(db, enrollment_id)
    modules_out: list[dict[str, Any]] = []
    next_step_id: int | None = None
    for module in await _load_modules_with_children(db, course.id):
        lessons_out: list[dict[str, Any]] = []
        for lesson in await _lessons_for_module(db, module.id):
            steps_out: list[dict[str, Any]] = []
            for step in await _steps_for_lesson(db, lesson.id):
                prog = progress_map.get(step.id)
                if next_step_id is None and (prog is None or prog.state != "completed"):
                    next_step_id = step.id
                steps_out.append(await _serialize_step(step, prog))
            lessons_out.append({
                "id": lesson.id, "slug": lesson.slug, "title": lesson.title,
                "summary": lesson.summary, "sort_order": lesson.sort_order,
                "steps": steps_out,
            })
        modules_out.append({
            "id": module.id, "slug": module.slug, "title": module.title,
            "description": module.description, "sort_order": module.sort_order,
            "lessons": lessons_out,
        })
    return {
        "course": _course_to_dict(
            course,
            await _count_modules(db, course.id),
            await _count_steps(db, course.id),
        ),
        "modules": modules_out,
        "enrollment_id": enrollment_id,
        "next_step_id": next_step_id,
    }


async def user_enrollments(db: AsyncSession, user_id: str) -> list[dict[str, Any]]:
    rows = await db.execute(
        select(LMSEnrollment, LMSCourse)
        .join(LMSCourse, LMSCourse.id == LMSEnrollment.course_id)
        .where(LMSEnrollment.user_id == user_id)
        .order_by(LMSEnrollment.enrolled_at.desc()),
    )
    result: list[dict[str, Any]] = []
    for enrollment, course in rows.all():
        total = await _count_steps(db, course.id)
        completed_r = await db.execute(
            select(sa_func.count(LMSProgress.id)).where(
                LMSProgress.enrollment_id == enrollment.id,
                LMSProgress.state == "completed",
            ),
        )
        completed = int(completed_r.scalar_one() or 0)
        percent = int(round(100 * completed / total)) if total else 0
        result.append({
            "id": enrollment.id,
            "course_id": course.id,
            "course_slug": course.slug,
            "course_title": course.title,
            "status": enrollment.status,
            "enrolled_at": enrollment.enrolled_at,
            "completed_at": enrollment.completed_at,
            "completed_steps": completed,
            "total_steps": total,
            "percent_complete": percent,
        })
    return result
