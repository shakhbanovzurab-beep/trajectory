"""Admin LMS endpoints: cohorts, mentor assignments, analytics."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import func as sa_func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.lms import LMSCourse, LMSEnrollment, LMSEvent, LMSProgress
from app.models.user import User
from app.schemas.lms import CohortCreate
from app.services.auth_service import get_admin_user
from app.services.lms_cohort_service import (
    assign_mentor, course_cohorts, create_cohort,
)
from app.services.lms_course_service import get_course_by_id
from app.services.lms_seed_service import seed_pilot

router = APIRouter(prefix="/learn/admin", tags=["learn-admin"])


@router.post("/courses/{course_id}/cohorts")
async def create_course_cohort(
    course_id: int,
    payload: CohortCreate,
    user: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    course = await get_course_by_id(db, course_id)
    cohort = await create_cohort(
        db, course, payload.slug, payload.name,
        payload.starts_at, payload.ends_at,
    )
    return {
        "id": cohort.id, "slug": cohort.slug, "name": cohort.name,
        "channel_id": cohort.channel_id,
    }


@router.get("/courses/{course_id}/cohorts")
async def list_course_cohorts(
    course_id: int,
    user: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    cohorts = await course_cohorts(db, course_id)
    return [
        {
            "id": c.id, "slug": c.slug, "name": c.name,
            "channel_id": c.channel_id,
            "starts_at": c.starts_at, "ends_at": c.ends_at,
        }
        for c in cohorts
    ]


@router.post("/cohorts/{cohort_id}/mentors/{user_id}")
async def add_mentor(
    cohort_id: int,
    user_id: str,
    user: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    assignment = await assign_mentor(db, cohort_id, user_id)
    return {"assignment_id": assignment.id, "cohort_id": cohort_id, "user_id": user_id}


@router.get("/analytics/overview")
async def analytics_overview(
    user: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    total_courses = (await db.execute(select(sa_func.count(LMSCourse.id)))).scalar_one()
    published = (
        await db.execute(
            select(sa_func.count(LMSCourse.id)).where(LMSCourse.status == "published"),
        )
    ).scalar_one()
    enrollments = (
        await db.execute(select(sa_func.count(LMSEnrollment.id)))
    ).scalar_one()
    completed_enrollments = (
        await db.execute(
            select(sa_func.count(LMSEnrollment.id))
            .where(LMSEnrollment.status == "completed"),
        )
    ).scalar_one()
    steps_done = (
        await db.execute(
            select(sa_func.count(LMSProgress.id))
            .where(LMSProgress.state == "completed"),
        )
    ).scalar_one()
    return {
        "courses_total": int(total_courses or 0),
        "courses_published": int(published or 0),
        "enrollments_total": int(enrollments or 0),
        "enrollments_completed": int(completed_enrollments or 0),
        "steps_completed_total": int(steps_done or 0),
    }


@router.get("/analytics/course/{course_id}/funnel")
async def course_funnel(
    course_id: int,
    user: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    from app.models.lms import LMSLesson, LMSModule, LMSStep

    r = await db.execute(
        select(LMSStep.id, LMSStep.title, LMSStep.sort_order)
        .join(LMSLesson, LMSStep.lesson_id == LMSLesson.id)
        .join(LMSModule, LMSLesson.module_id == LMSModule.id)
        .where(LMSModule.course_id == course_id)
        .order_by(LMSModule.sort_order, LMSLesson.sort_order, LMSStep.sort_order),
    )
    steps = list(r.all())
    funnel: list[dict[str, Any]] = []
    for step_id, title, _ in steps:
        started_r = await db.execute(
            select(sa_func.count(LMSProgress.id))
            .where(LMSProgress.step_id == step_id),
        )
        completed_r = await db.execute(
            select(sa_func.count(LMSProgress.id))
            .where(
                LMSProgress.step_id == step_id,
                LMSProgress.state == "completed",
            ),
        )
        funnel.append({
            "step_id": step_id,
            "title": title,
            "started": int(started_r.scalar_one() or 0),
            "completed": int(completed_r.scalar_one() or 0),
        })
    return funnel


@router.post("/seed/pilot")
async def seed_pilot_course(
    user: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await seed_pilot(db)


@router.get("/events/recent")
async def recent_events(
    limit: int = 50,
    user: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    safe_limit = max(1, min(int(limit), 500))
    r = await db.execute(
        select(LMSEvent).order_by(LMSEvent.created_at.desc()).limit(safe_limit),
    )
    return [
        {
            "id": e.id, "user_id": e.user_id, "event_type": e.event_type,
            "entity_type": e.entity_type, "entity_id": e.entity_id,
            "meta": dict(e.meta or {}), "created_at": e.created_at,
        }
        for e in r.scalars().all()
    ]
