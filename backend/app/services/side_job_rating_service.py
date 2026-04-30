"""Mutual ratings after a side-job is accepted/closed."""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.side_job import SideJob, SideJobRating
from app.schemas.side_job import RatingCreate

_RATABLE_STATUSES = {"ACCEPTED", "CLOSED"}


async def submit_rating(
    db: AsyncSession,
    job: SideJob,
    rater_id: str,
    data: RatingCreate,
) -> SideJobRating:
    if job.status not in _RATABLE_STATUSES:
        raise HTTPException(400, "Ratings are only allowed after the job is accepted or closed")

    _assert_is_participant(job, rater_id)

    existing = (await db.execute(
        select(SideJobRating).where(
            SideJobRating.side_job_id == job.id,
            SideJobRating.rater_id == rater_id,
        )
    )).scalar_one_or_none()
    if existing:
        raise HTTPException(409, "Rating already submitted")

    rating = SideJobRating(
        side_job_id=job.id,
        rater_id=rater_id,
        ratee_id=data.ratee_id,
        score=data.score,
        comment=data.comment,
    )
    db.add(rating)
    await db.flush()
    return rating


async def get_ratings(db: AsyncSession, job_id: str) -> list[SideJobRating]:
    rows = await db.execute(
        select(SideJobRating).where(SideJobRating.side_job_id == job_id)
    )
    return list(rows.scalars())


def _assert_is_participant(job: SideJob, user_id: str) -> None:
    if job.employer_id != user_id and job.assigned_student_id != user_id:
        raise HTTPException(403, "Only job participants can submit a rating")
