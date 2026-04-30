"""Explicit outcome events from the employer UI (hired/rejected/etc.)

Implicit events (`applied`, `invited`, `interview_*`) are recorded by hooks
in invitations.py and vacancy_interactions.py. This router covers the cases
that don't have a natural lifecycle hook — primarily the "Hired" / "Rejected"
buttons in EmployerCandidates.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.models.vacancy import Vacancy
from app.services.auth_service import get_current_user
from app.services.outcome_capture_service import VALID_EVENTS, record_outcome


router = APIRouter(prefix="/outcome", tags=["outcome"])


class OutcomeRequest(BaseModel):
    vacancy_id: str
    candidate_id: str
    event: str


@router.post("")
async def post_outcome(
    req: OutcomeRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if req.event not in VALID_EVENTS:
        raise HTTPException(status_code=400, detail=f"Unknown event: {req.event}")

    # Authorisation: the user must own the vacancy (employer) OR be the candidate.
    vacancy = (await db.execute(
        select(Vacancy).where(Vacancy.id == req.vacancy_id)
    )).scalar_one_or_none()
    if not vacancy:
        raise HTTPException(status_code=404, detail="Vacancy not found")

    is_owner = vacancy.created_by == user.id
    is_subject = user.id == req.candidate_id
    if not (is_owner or is_subject or user.is_admin):
        raise HTTPException(status_code=403, detail="Forbidden")

    actor = "employer" if is_owner else "student"
    await record_outcome(db, req.candidate_id, req.vacancy_id, req.event, actor)
    await db.commit()
    return {"ok": True}
