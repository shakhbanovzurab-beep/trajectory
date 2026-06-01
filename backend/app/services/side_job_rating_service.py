"""Mutual ratings after a side-job is accepted/closed."""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.side_job import SideJob, SideJobRating
from app.models.user import User
from app.schemas.side_job import RatingCreate
from app.services import side_job_events

_RATABLE_STATUSES = {"ACCEPTED", "PAID", "RESOLVED", "CLOSED"}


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
    await side_job_events.emit(
        db, job=job, kind="rating_received", user_ids=[data.ratee_id],
        title=f"Новая оценка · {rating.score}/10",
        body=data.comment or job.title,
    )
    return rating


async def get_ratings(db: AsyncSession, job_id: str) -> list[SideJobRating]:
    rows = await db.execute(
        select(SideJobRating).where(SideJobRating.side_job_id == job_id)
    )
    return list(rows.scalars())


def _assert_is_participant(job: SideJob, user_id: str) -> None:
    if job.employer_id != user_id and job.assigned_student_id != user_id:
        raise HTTPException(403, "Only job participants can submit a rating")


async def student_reputation(
    db: AsyncSession, student_id: str, *, recent_limit: int = 5,
) -> dict:
    """Aggregate side-job reputation of a student, visible to any employer."""
    avg_score, count = (await db.execute(
        select(func.avg(SideJobRating.score), func.count(SideJobRating.id))
        .where(SideJobRating.ratee_id == student_id)
    )).one()
    if not count:
        return {"avg": None, "count": 0, "recent": []}
    rows = (await db.execute(
        select(SideJobRating, SideJob.title, User.name)
        .join(SideJob, SideJob.id == SideJobRating.side_job_id)
        .join(User, User.id == SideJobRating.rater_id)
        .where(SideJobRating.ratee_id == student_id)
        .order_by(SideJobRating.created_at.desc())
        .limit(recent_limit)
    )).all()
    recent = [
        {
            "score": r.score,
            "comment": r.comment,
            "job_title": title,
            "rater_name": name,
            "created_at": r.created_at,
        }
        for r, title, name in rows
    ]
    return {"avg": round(float(avg_score), 2), "count": count, "recent": recent}


async def students_rating_summary(
    db: AsyncSession, student_ids: list[str],
) -> dict[str, dict]:
    """Batch avg+count per student for list/search badges. Keyed by student id."""
    if not student_ids:
        return {}
    rows = (await db.execute(
        select(
            SideJobRating.ratee_id,
            func.avg(SideJobRating.score),
            func.count(SideJobRating.id),
        )
        .where(SideJobRating.ratee_id.in_(student_ids))
        .group_by(SideJobRating.ratee_id)
    )).all()
    return {rid: {"avg": round(float(avg), 2), "count": cnt} for rid, avg, cnt in rows}
