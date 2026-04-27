"""Peer-review distribution and scoring.

When a student submits to a peer_review step:
1. Create `LMSSubmission(status='needs_review')` as usual.
2. This service picks N other active enrollees in the same course (excluding
   the author and anyone who already had too many open reviews) and creates
   `LMSPeerAssignment` rows.
3. Reviewers see them in their queue; once all required reviews are in,
   we aggregate `overall_score` and mark the submission `approved`.
"""

from __future__ import annotations

import random
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.lms import (
    LMSEnrollment, LMSLesson, LMSModule, LMSPeerAssignment, LMSStep,
    LMSSubmission,
)
from app.models.user import User

DEFAULT_REVIEWERS = 3
DEFAULT_DUE_DAYS = 7
MAX_OPEN_PER_USER = 5


def _now_naive_utc() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


async def _course_for_step(db: AsyncSession, step_id: int) -> int | None:
    q = (
        select(LMSModule.course_id)
        .join(LMSLesson, LMSLesson.module_id == LMSModule.id)
        .join(LMSStep, LMSStep.lesson_id == LMSLesson.id)
        .where(LMSStep.id == step_id)
    )
    return (await db.execute(q)).scalar_one_or_none()


async def _eligible_reviewers(
    db: AsyncSession, course_id: int, author_user_id: str, step_id: int,
) -> list[str]:
    q = (
        select(LMSEnrollment.user_id)
        .where(
            LMSEnrollment.course_id == course_id,
            LMSEnrollment.user_id != author_user_id,
            LMSEnrollment.status.in_(("active", "completed")),
        )
    )
    candidates = list((await db.execute(q)).scalars().all())
    if not candidates:
        return []
    busy = await _currently_busy(db, candidates, step_id)
    free = [uid for uid in candidates if uid not in busy]
    random.shuffle(free)
    return free


async def _currently_busy(
    db: AsyncSession, user_ids: list[str], step_id: int,
) -> set[str]:
    q = (
        select(LMSPeerAssignment.reviewer_id, func.count(LMSPeerAssignment.id))
        .where(
            LMSPeerAssignment.reviewer_id.in_(user_ids),
            LMSPeerAssignment.status.in_(("pending", "in_progress")),
            LMSPeerAssignment.submission_id.in_(
                select(LMSSubmission.id).where(LMSSubmission.step_id == step_id),
            ),
        )
        .group_by(LMSPeerAssignment.reviewer_id)
    )
    rows = (await db.execute(q)).all()
    return {uid for uid, cnt in rows if cnt >= MAX_OPEN_PER_USER}


async def distribute(
    db: AsyncSession, submission_id: int,
    reviewers_needed: int = DEFAULT_REVIEWERS,
) -> list[int]:
    """Create peer-assignment rows for a submission. Returns the new ids."""
    sub = await db.get(LMSSubmission, submission_id)
    if sub is None:
        raise HTTPException(404, "Отправка не найдена")
    course_id = await _course_for_step(db, sub.step_id)
    if course_id is None:
        return []
    pool = await _eligible_reviewers(db, course_id, sub.user_id, sub.step_id)
    picked = pool[:reviewers_needed]
    due_at = _now_naive_utc() + timedelta(days=DEFAULT_DUE_DAYS)
    created_ids: list[int] = []
    for reviewer_id in picked:
        row = LMSPeerAssignment(
            submission_id=submission_id, reviewer_id=reviewer_id,
            status="pending", due_at=due_at,
        )
        db.add(row)
        await db.flush()
        created_ids.append(row.id)
    await db.commit()
    return created_ids


async def _hydrate_assignment(
    db: AsyncSession, assignment: LMSPeerAssignment,
) -> dict[str, Any]:
    sub = await db.get(LMSSubmission, assignment.submission_id)
    step_title = "Проект"
    if sub is not None:
        step = await db.get(LMSStep, sub.step_id)
        step_title = step.title if step else step_title
    return {
        "id": assignment.id, "submission_id": assignment.submission_id,
        "step_id": sub.step_id if sub else 0, "step_title": step_title,
        "status": assignment.status, "due_at": assignment.due_at,
        "assigned_at": assignment.assigned_at,
        "submitted_at": assignment.submitted_at,
        "overall_score": assignment.overall_score,
    }


async def my_queue(db: AsyncSession, user_id: str) -> list[dict[str, Any]]:
    q = (
        select(LMSPeerAssignment)
        .where(LMSPeerAssignment.reviewer_id == user_id)
        .order_by(LMSPeerAssignment.assigned_at.desc())
        .limit(50)
    )
    rows = list((await db.execute(q)).scalars().all())
    return [await _hydrate_assignment(db, a) for a in rows]


async def submit_review(
    db: AsyncSession, assignment_id: int, reviewer_id: str,
    rubric_scores: dict[str, int], feedback: str,
) -> dict[str, Any]:
    assignment = await db.get(LMSPeerAssignment, assignment_id)
    if assignment is None or assignment.reviewer_id != reviewer_id:
        raise HTTPException(404, "Задание на ревью не найдено")
    if assignment.status == "submitted":
        raise HTTPException(409, "Ревью уже отправлено")
    scores = [int(v) for v in rubric_scores.values() if isinstance(v, (int, float))]
    overall = int(round(sum(scores) / len(scores))) if scores else 0
    assignment.rubric_scores = rubric_scores
    assignment.feedback = feedback
    assignment.overall_score = overall
    assignment.status = "submitted"
    assignment.submitted_at = _now_naive_utc()
    await db.commit()
    await _maybe_close_submission(db, assignment.submission_id)
    return {
        "id": assignment.id, "overall_score": overall, "status": "submitted",
    }


async def _maybe_close_submission(db: AsyncSession, submission_id: int) -> None:
    q = select(LMSPeerAssignment).where(
        LMSPeerAssignment.submission_id == submission_id,
    )
    rows = list((await db.execute(q)).scalars().all())
    if not rows or any(r.status != "submitted" for r in rows):
        return
    scores = [r.overall_score for r in rows if r.overall_score is not None]
    if not scores:
        return
    avg = int(round(sum(scores) / len(scores)))
    sub = await db.get(LMSSubmission, submission_id)
    if sub is None:
        return
    sub.status = "approved" if avg >= 3 else "needs_review"
    sub.auto_grade_result = {
        "peer_review_avg": avg, "reviewers": len(scores),
    }
    sub.reviewed_at = _now_naive_utc()
    await db.commit()


async def _author_name(db: AsyncSession, user_id: str | None) -> str | None:
    if not user_id:
        return None
    u = await db.get(User, user_id)
    return u.name if u else None
