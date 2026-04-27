"""Mentor queue: submissions awaiting review, inline comments, SLA timer."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.lms import (
    LMSCohort, LMSEnrollment, LMSMentorAssignment, LMSReviewComment,
    LMSStep, LMSSubmission,
)
from app.models.user import User


def _now_naive_utc() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


_SLA_HOURS_DEFAULT = 48


async def is_mentor(db: AsyncSession, user_id: str) -> bool:
    r = await db.execute(
        select(LMSMentorAssignment.id).where(LMSMentorAssignment.user_id == user_id).limit(1),
    )
    return r.scalar_one_or_none() is not None


def _sla_deadline() -> datetime:
    return _now_naive_utc() + timedelta(hours=_SLA_HOURS_DEFAULT)


async def create_submission(
    db: AsyncSession,
    user_id: str,
    enrollment_id: int,
    step: LMSStep,
    content: dict[str, Any],
    artifact_s3_key: str | None,
    auto_grade: dict[str, Any] | None,
) -> LMSSubmission:
    status = "auto_graded" if auto_grade else "needs_review"
    if step.requires_mentor:
        status = "needs_review"
    sub = LMSSubmission(
        enrollment_id=enrollment_id,
        step_id=step.id,
        user_id=user_id,
        status=status,
        content=content,
        artifact_s3_key=artifact_s3_key,
        auto_grade_result=auto_grade,
        sla_deadline=_sla_deadline() if status == "needs_review" else None,
    )
    db.add(sub)
    await db.flush()
    return sub


async def _load_submission(db: AsyncSession, submission_id: int) -> LMSSubmission:
    r = await db.execute(
        select(LMSSubmission).where(LMSSubmission.id == submission_id),
    )
    sub = r.scalar_one_or_none()
    if not sub:
        raise HTTPException(status_code=404, detail="Сдача не найдена")
    return sub


async def _with_step_user(
    db: AsyncSession, submission: LMSSubmission,
) -> tuple[LMSStep, User | None]:
    step_r = await db.execute(
        select(LMSStep).where(LMSStep.id == submission.step_id),
    )
    step = step_r.scalar_one()
    user_r = await db.execute(select(User).where(User.id == submission.user_id))
    return step, user_r.scalar_one_or_none()


def _serialize_submission(
    submission: LMSSubmission, step: LMSStep, user: User | None,
) -> dict[str, Any]:
    return {
        "id": submission.id,
        "step_id": submission.step_id,
        "step_title": step.title,
        "user_id": submission.user_id,
        "user_name": user.name if user else None,
        "status": submission.status,
        "content": dict(submission.content or {}),
        "artifact_s3_key": submission.artifact_s3_key,
        "auto_grade_result": submission.auto_grade_result,
        "mentor_id": submission.mentor_id,
        "mentor_feedback": submission.mentor_feedback,
        "sla_deadline": submission.sla_deadline,
        "created_at": submission.created_at,
        "reviewed_at": submission.reviewed_at,
    }


async def get_submission(
    db: AsyncSession, submission_id: int,
) -> dict[str, Any]:
    sub = await _load_submission(db, submission_id)
    step, user = await _with_step_user(db, sub)
    return _serialize_submission(sub, step, user)


async def mentor_queue(db: AsyncSession) -> list[dict[str, Any]]:
    r = await db.execute(
        select(LMSSubmission)
        .where(LMSSubmission.status == "needs_review")
        .order_by(LMSSubmission.created_at.asc()),
    )
    subs = r.scalars().all()
    out: list[dict[str, Any]] = []
    for sub in subs:
        step, user = await _with_step_user(db, sub)
        out.append(_serialize_submission(sub, step, user))
    return out


async def decide_submission(
    db: AsyncSession, submission_id: int,
    mentor_id: str, status: str, feedback: str | None,
) -> dict[str, Any]:
    if status not in ("approved", "rejected"):
        raise HTTPException(status_code=400, detail="Недопустимый статус")
    sub = await _load_submission(db, submission_id)
    sub.status = status
    sub.mentor_id = mentor_id
    sub.mentor_feedback = feedback
    sub.reviewed_at = _now_naive_utc()
    await db.commit()
    return await get_submission(db, submission_id)


async def list_review_comments(
    db: AsyncSession, submission_id: int,
) -> list[dict[str, Any]]:
    r = await db.execute(
        select(LMSReviewComment, User)
        .outerjoin(User, User.id == LMSReviewComment.author_id)
        .where(LMSReviewComment.submission_id == submission_id)
        .order_by(LMSReviewComment.created_at.asc()),
    )
    out: list[dict[str, Any]] = []
    for comment, author in r.all():
        out.append({
            "id": comment.id,
            "author_id": comment.author_id,
            "author_name": author.name if author else None,
            "file_path": comment.file_path,
            "line_number": comment.line_number,
            "cell_index": comment.cell_index,
            "body": comment.body,
            "created_at": comment.created_at,
        })
    return out


async def add_review_comment(
    db: AsyncSession,
    submission_id: int,
    author_id: str,
    body: str,
    file_path: str | None,
    line_number: int | None,
    cell_index: int | None = None,
) -> dict[str, Any]:
    await _load_submission(db, submission_id)
    comment = LMSReviewComment(
        submission_id=submission_id,
        author_id=author_id,
        body=body,
        file_path=file_path,
        line_number=line_number,
        cell_index=cell_index,
    )
    db.add(comment)
    await db.commit()
    await db.refresh(comment)
    return {
        "id": comment.id,
        "author_id": comment.author_id,
        "author_name": None,
        "file_path": comment.file_path,
        "line_number": comment.line_number,
        "cell_index": comment.cell_index,
        "body": comment.body,
        "created_at": comment.created_at,
    }


async def user_submissions(
    db: AsyncSession, user_id: str, step_id: int,
) -> list[dict[str, Any]]:
    r = await db.execute(
        select(LMSSubmission)
        .where(LMSSubmission.user_id == user_id, LMSSubmission.step_id == step_id)
        .order_by(LMSSubmission.created_at.desc()),
    )
    out: list[dict[str, Any]] = []
    for sub in r.scalars().all():
        step, user = await _with_step_user(db, sub)
        out.append(_serialize_submission(sub, step, user))
    return out


async def _assert_enrollment(
    db: AsyncSession, user_id: str, enrollment_id: int,
) -> LMSEnrollment:
    r = await db.execute(
        select(LMSEnrollment).where(
            LMSEnrollment.id == enrollment_id,
            LMSEnrollment.user_id == user_id,
        ),
    )
    enrollment = r.scalar_one_or_none()
    if not enrollment:
        raise HTTPException(status_code=403, detail="Чужая запись на курс")
    return enrollment


async def ensure_submission_allowed(
    db: AsyncSession, user_id: str, enrollment_id: int,
) -> LMSEnrollment:
    return await _assert_enrollment(db, user_id, enrollment_id)


async def find_cohort_for_user(
    db: AsyncSession, enrollment: LMSEnrollment,
) -> LMSCohort | None:
    if enrollment.cohort_id is None:
        return None
    r = await db.execute(
        select(LMSCohort).where(LMSCohort.id == enrollment.cohort_id),
    )
    return r.scalar_one_or_none()
