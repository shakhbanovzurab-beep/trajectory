"""Threaded code-review comments on student submissions.

Leverages the existing `lms_review_comments` table plus new `parent_id`,
`resolved_at`, `resolved_by` columns. Anchors are optional file/line/cell.
Permission model: submission author + course mentors can read/write;
mentors can resolve.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.lms import (
    LMSCourseAuthor, LMSEnrollment, LMSLesson, LMSMentorAssignment, LMSModule,
    LMSReviewComment, LMSStep, LMSSubmission,
)
from app.models.user import User


def _now_naive_utc() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


async def _fetch_submission(db: AsyncSession, submission_id: int) -> LMSSubmission:
    sub = await db.get(LMSSubmission, submission_id)
    if sub is None:
        raise HTTPException(404, "Отправка не найдена")
    return sub


async def _course_id_for_submission(
    db: AsyncSession, submission: LMSSubmission,
) -> int:
    q = (
        select(LMSModule.course_id)
        .join(LMSLesson, LMSLesson.module_id == LMSModule.id)
        .join(LMSStep, LMSStep.lesson_id == LMSLesson.id)
        .where(LMSStep.id == submission.step_id)
    )
    row = (await db.execute(q)).scalar_one_or_none()
    if row is None:
        raise HTTPException(404, "Курс не найден")
    return int(row)


async def _is_mentor_or_author(
    db: AsyncSession, user: User, course_id: int,
) -> bool:
    if user.is_admin:
        return True
    q_a = select(LMSCourseAuthor.id).where(
        LMSCourseAuthor.course_id == course_id, LMSCourseAuthor.user_id == user.id,
    )
    if (await db.execute(q_a)).scalar_one_or_none():
        return True
    q_m = (
        select(LMSMentorAssignment.id)
        .join(LMSEnrollment, LMSEnrollment.cohort_id == LMSMentorAssignment.cohort_id)
        .where(
            LMSMentorAssignment.user_id == user.id,
            LMSEnrollment.course_id == course_id,
        )
        .limit(1)
    )
    return (await db.execute(q_m)).scalar_one_or_none() is not None


async def _assert_access(
    db: AsyncSession, user: User, submission: LMSSubmission,
) -> tuple[int, bool]:
    """Return (course_id, is_reviewer). Raises 403 if user cannot access."""
    course_id = await _course_id_for_submission(db, submission)
    is_reviewer = await _is_mentor_or_author(db, user, course_id)
    if submission.user_id != user.id and not is_reviewer:
        raise HTTPException(403, "Нет доступа к этой отправке")
    return course_id, is_reviewer


def _to_dict(c: LMSReviewComment, author_name: str | None) -> dict[str, Any]:
    return {
        "id": c.id, "submission_id": c.submission_id, "author_id": c.author_id,
        "author_name": author_name, "parent_id": c.parent_id,
        "file_path": c.file_path, "line_number": c.line_number,
        "cell_index": c.cell_index, "body": c.body,
        "resolved_at": c.resolved_at, "created_at": c.created_at,
    }


async def _hydrate_authors(
    db: AsyncSession, comments: list[LMSReviewComment],
) -> dict[str, str]:
    author_ids = {c.author_id for c in comments if c.author_id}
    if not author_ids:
        return {}
    users = (
        await db.execute(select(User).where(User.id.in_(author_ids)))
    ).scalars().all()
    return {u.id: (u.name or u.email or u.id) for u in users}


async def list_comments(
    db: AsyncSession, submission_id: int, user: User,
) -> list[dict[str, Any]]:
    sub = await _fetch_submission(db, submission_id)
    await _assert_access(db, user, sub)
    q = (
        select(LMSReviewComment)
        .where(LMSReviewComment.submission_id == submission_id)
        .order_by(LMSReviewComment.created_at.asc())
    )
    rows = list((await db.execute(q)).scalars().all())
    names = await _hydrate_authors(db, rows)
    return [_to_dict(c, names.get(c.author_id or "")) for c in rows]


async def create_comment(
    db: AsyncSession, submission_id: int, user: User, payload: dict[str, Any],
) -> dict[str, Any]:
    sub = await _fetch_submission(db, submission_id)
    await _assert_access(db, user, sub)
    comment = LMSReviewComment(
        submission_id=submission_id, author_id=user.id,
        parent_id=payload.get("parent_id"),
        file_path=payload.get("file_path"),
        line_number=payload.get("line_number"),
        cell_index=payload.get("cell_index"),
        body=payload["body"],
    )
    db.add(comment)
    await db.commit()
    await db.refresh(comment)
    return _to_dict(comment, user.name or user.email)


async def resolve_comment(
    db: AsyncSession, comment_id: int, user: User,
) -> dict[str, Any]:
    comment = await db.get(LMSReviewComment, comment_id)
    if comment is None:
        raise HTTPException(404, "Комментарий не найден")
    sub = await _fetch_submission(db, comment.submission_id)
    _, is_reviewer = await _assert_access(db, user, sub)
    if not is_reviewer:
        raise HTTPException(403, "Разрешать тред могут только ревьюеры")
    await db.execute(
        update(LMSReviewComment)
        .where(LMSReviewComment.id == comment_id)
        .values(resolved_at=_now_naive_utc(), resolved_by=user.id),
    )
    await db.commit()
    await db.refresh(comment)
    return _to_dict(comment, user.name or user.email)
