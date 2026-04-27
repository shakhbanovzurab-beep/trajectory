"""Course flow analytics: per-step funnel, completion rates, time-to-complete,
plagiarism flag count. Read-optimised aggregations over the existing tables.

Queries deliberately do `count()`/`avg()` without window functions so the DB
can serve them from indexes (enrollment_id, step_id, state).
"""

from __future__ import annotations

from typing import Any

from fastapi import HTTPException
from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.lms import (
    LMSCourse, LMSEnrollment, LMSLesson, LMSModule, LMSPlagiarismMatch,
    LMSProgress, LMSStep,
)


async def _resolve_course(db: AsyncSession, slug: str) -> LMSCourse:
    course = (
        await db.execute(select(LMSCourse).where(LMSCourse.slug == slug))
    ).scalar_one_or_none()
    if course is None:
        raise HTTPException(404, "Курс не найден")
    return course


async def _enrollment_counts(
    db: AsyncSession, course_id: int,
) -> tuple[int, int, int]:
    q = (
        select(LMSEnrollment.status, func.count(LMSEnrollment.id))
        .where(LMSEnrollment.course_id == course_id)
        .group_by(LMSEnrollment.status)
    )
    total = 0
    active = 0
    completed = 0
    for status, cnt in (await db.execute(q)).all():
        total += int(cnt)
        if status == "active":
            active = int(cnt)
        elif status == "completed":
            completed = int(cnt)
    return total, active, completed


async def _fetch_steps(
    db: AsyncSession, course_id: int,
) -> list[LMSStep]:
    q = (
        select(LMSStep)
        .join(LMSLesson, LMSLesson.id == LMSStep.lesson_id)
        .join(LMSModule, LMSModule.id == LMSLesson.module_id)
        .where(LMSModule.course_id == course_id)
        .order_by(LMSModule.sort_order, LMSLesson.sort_order, LMSStep.sort_order)
    )
    return list((await db.execute(q)).scalars().all())


async def _step_stats(
    db: AsyncSession, step_id: int, enrolled: int,
) -> dict[str, Any]:
    q = (
        select(
            LMSProgress.state,
            func.count(LMSProgress.id),
            func.avg(LMSProgress.attempts),
        )
        .where(LMSProgress.step_id == step_id)
        .group_by(LMSProgress.state)
    )
    started = 0
    completed = 0
    avg_attempts = 0.0
    for state, cnt, avg_att in (await db.execute(q)).all():
        if state in ("in_progress", "completed"):
            started += int(cnt)
            if avg_att:
                avg_attempts = float(avg_att)
        if state == "completed":
            completed = int(cnt)
    return {
        "enrolled": enrolled,
        "started": started,
        "completed": completed,
        "avg_attempts": round(avg_attempts, 2),
    }


async def _avg_minutes_per_step(db: AsyncSession, step_id: int) -> float | None:
    q = (
        select(
            func.avg(
                func.extract(
                    "epoch", LMSProgress.completed_at - LMSProgress.started_at,
                ) / 60.0,
            ),
        )
        .where(
            and_(
                LMSProgress.step_id == step_id,
                LMSProgress.started_at.is_not(None),
                LMSProgress.completed_at.is_not(None),
            ),
        )
    )
    val = (await db.execute(q)).scalar_one_or_none()
    return round(float(val), 1) if val is not None else None


async def _funnel(
    db: AsyncSession, course_id: int, enrolled: int,
) -> list[dict[str, Any]]:
    steps = await _fetch_steps(db, course_id)
    funnel: list[dict[str, Any]] = []
    for step in steps:
        stats = await _step_stats(db, step.id, enrolled)
        minutes = await _avg_minutes_per_step(db, step.id)
        funnel.append({
            "step_id": step.id, "step_title": step.title,
            "step_type": step.step_type,
            "enrolled": stats["enrolled"], "started": stats["started"],
            "completed": stats["completed"],
            "avg_attempts": stats["avg_attempts"], "avg_minutes": minutes,
        })
    return funnel


async def _plagiarism_count(db: AsyncSession, course_id: int) -> int:
    q = (
        select(func.count(LMSPlagiarismMatch.id))
        .join(LMSStep, LMSStep.id == LMSPlagiarismMatch.step_id)
        .join(LMSLesson, LMSLesson.id == LMSStep.lesson_id)
        .join(LMSModule, LMSModule.id == LMSLesson.module_id)
        .where(LMSModule.course_id == course_id)
    )
    return int((await db.execute(q)).scalar_one() or 0)


async def _avg_time_to_complete_days(
    db: AsyncSession, course_id: int,
) -> float | None:
    q = (
        select(
            func.avg(
                func.extract(
                    "epoch", LMSEnrollment.completed_at - LMSEnrollment.enrolled_at,
                ) / 86400.0,
            ),
        )
        .where(
            LMSEnrollment.course_id == course_id,
            LMSEnrollment.completed_at.is_not(None),
        )
    )
    val = (await db.execute(q)).scalar_one_or_none()
    return round(float(val), 1) if val is not None else None


async def course_flow(db: AsyncSession, slug: str) -> dict[str, Any]:
    course = await _resolve_course(db, slug)
    total, active, completed = await _enrollment_counts(db, course.id)
    funnel = await _funnel(db, course.id, enrolled=total)
    flags = await _plagiarism_count(db, course.id)
    ttc = await _avg_time_to_complete_days(db, course.id)
    return {
        "course_id": course.id, "course_slug": course.slug,
        "enrollments_total": total,
        "enrollments_active": active,
        "enrollments_completed": completed,
        "completion_rate": round(completed / total, 4) if total else 0.0,
        "funnel": funnel,
        "plagiarism_flags": flags,
        "avg_time_to_complete_days": ttc,
    }
