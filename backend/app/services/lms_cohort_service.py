"""Cohort and course-community bridge: create an LMS cohort and spin up a
private Trajectory channel to serve as its cohort chat (Plan §5.5)."""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.channel import Channel, ChannelAdmin
from app.models.lms import (
    LMSCohort, LMSCourse, LMSEnrollment, LMSMentorAssignment,
)


_CHANNEL_SLUG_MAX = 50


def _cohort_channel_slug(course_slug: str, cohort_slug: str) -> str:
    slug = f"learn-{course_slug}-{cohort_slug}".lower()
    return slug[:_CHANNEL_SLUG_MAX]


async def _get_or_create_cohort_channel(
    db: AsyncSession, course: LMSCourse, cohort_slug: str, cohort_name: str,
) -> Channel:
    slug = _cohort_channel_slug(course.slug, cohort_slug)
    r = await db.execute(select(Channel).where(Channel.slug == slug))
    channel = r.scalar_one_or_none()
    if channel:
        return channel
    channel = Channel(
        slug=slug,
        name=f"{course.title} · {cohort_name}",
        description=f"Когорт-чат курса «{course.title}»",
        admin_only=False,
    )
    db.add(channel)
    await db.flush()
    return channel


async def create_cohort(
    db: AsyncSession, course: LMSCourse, slug: str, name: str,
    starts_at=None, ends_at=None,
) -> LMSCohort:
    existing_r = await db.execute(
        select(LMSCohort).where(
            LMSCohort.course_id == course.id, LMSCohort.slug == slug,
        ),
    )
    existing = existing_r.scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=409, detail="Когорта с таким slug уже есть")
    channel = await _get_or_create_cohort_channel(db, course, slug, name)
    cohort = LMSCohort(
        course_id=course.id, slug=slug, name=name,
        channel_id=channel.id, starts_at=starts_at, ends_at=ends_at,
    )
    db.add(cohort)
    await db.commit()
    await db.refresh(cohort)
    return cohort


async def assign_mentor(
    db: AsyncSession, cohort_id: int, user_id: str, role: str = "primary",
) -> LMSMentorAssignment:
    r = await db.execute(
        select(LMSMentorAssignment).where(
            LMSMentorAssignment.cohort_id == cohort_id,
            LMSMentorAssignment.user_id == user_id,
        ),
    )
    existing = r.scalar_one_or_none()
    if existing:
        return existing
    assignment = LMSMentorAssignment(
        cohort_id=cohort_id, user_id=user_id, role=role,
    )
    db.add(assignment)
    cohort_r = await db.execute(select(LMSCohort).where(LMSCohort.id == cohort_id))
    cohort = cohort_r.scalar_one_or_none()
    if cohort and cohort.channel_id:
        admin_r = await db.execute(
            select(ChannelAdmin).where(
                ChannelAdmin.channel_id == cohort.channel_id,
                ChannelAdmin.user_id == user_id,
            ),
        )
        if not admin_r.scalar_one_or_none():
            db.add(ChannelAdmin(
                channel_id=cohort.channel_id, user_id=user_id, granted_by=None,
            ))
    await db.commit()
    await db.refresh(assignment)
    return assignment


async def attach_enrollment_to_cohort(
    db: AsyncSession, enrollment: LMSEnrollment, cohort_id: int,
) -> None:
    enrollment.cohort_id = cohort_id
    await db.commit()


async def course_cohorts(
    db: AsyncSession, course_id: int,
) -> list[LMSCohort]:
    r = await db.execute(
        select(LMSCohort).where(LMSCohort.course_id == course_id),
    )
    return list(r.scalars().all())
