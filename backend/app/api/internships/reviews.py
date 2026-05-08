"""Bidirectional reviews endpoint — student↔company evaluation post-completion."""

from __future__ import annotations

from arq.connections import ArqRedis
from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.internship import ReviewCreate, ReviewOut
from app.services.auth_service import get_current_user
from app.services.internships import (
    agreement_service as ag_svc,
    review_service,
)

router = APIRouter(prefix="/internships/agreements", tags=["internships"])


@router.post("/{agreement_id}/review", response_model=ReviewOut, status_code=201)
async def create_review(
    agreement_id: str,
    body: ReviewCreate,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ReviewOut:
    ag = await ag_svc.get_or_404(db, agreement_id)
    ag_svc.assert_visibility(ag, user)
    review = await review_service.create(
        db, ag, user,
        score=body.score,
        comment=body.comment,
        skill_assessment=body.skill_assessment,
    )
    await db.commit()
    await db.refresh(review)
    if review.rater_role == "company":
        await _enqueue_trajectory(request, agreement_id)
    return ReviewOut.model_validate(review)


async def _enqueue_trajectory(request: Request, agreement_id: str) -> None:
    redis: ArqRedis | None = getattr(request.app.state, "arq", None)
    if redis is None:
        return
    await redis.enqueue_job("generate_trajectory_job", agreement_id)
