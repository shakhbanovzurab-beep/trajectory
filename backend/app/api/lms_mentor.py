"""Mentor API: review queue, decide submissions, inline comments."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.lms import MentorDecision, ReviewCommentCreate
from app.services.auth_service import get_current_user
from app.services.lms_mentor_service import (
    add_review_comment, decide_submission, get_submission,
    is_mentor, list_review_comments, mentor_queue,
)

router = APIRouter(prefix="/learn/mentor", tags=["learn-mentor"])


async def _require_mentor(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> User:
    if user.is_admin:
        return user
    if not await is_mentor(db, user.id):
        raise HTTPException(status_code=403, detail="Нужны права наставника")
    return user


@router.get("/queue")
async def get_queue(
    user: User = Depends(_require_mentor),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    return await mentor_queue(db)


@router.get("/submissions/{submission_id}")
async def get_submission_detail(
    submission_id: int,
    user: User = Depends(_require_mentor),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    sub = await get_submission(db, submission_id)
    sub["comments"] = await list_review_comments(db, submission_id)
    return sub


@router.post("/submissions/{submission_id}/decide")
async def mentor_decide(
    submission_id: int,
    payload: MentorDecision,
    user: User = Depends(_require_mentor),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await decide_submission(
        db, submission_id, user.id, payload.status, payload.feedback,
    )


@router.post("/submissions/{submission_id}/comments")
async def post_comment(
    submission_id: int,
    payload: ReviewCommentCreate,
    user: User = Depends(_require_mentor),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await add_review_comment(
        db, submission_id, user.id, payload.body,
        payload.file_path, payload.line_number, payload.cell_index,
    )


@router.get("/submissions/{submission_id}/comments")
async def get_comments(
    submission_id: int,
    user: User = Depends(_require_mentor),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    return await list_review_comments(db, submission_id)
