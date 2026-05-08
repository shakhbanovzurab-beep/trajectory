"""Public period info — currently active period for the user-facing hub."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.internship import PeriodOut
from app.services.auth_service import get_current_user
from app.services.internships import period_service

router = APIRouter(prefix="/internships", tags=["internships"])


@router.get("/period/active", response_model=PeriodOut | None)
async def get_active_period(
    _user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PeriodOut | None:
    period = await period_service.get_current_active(db)
    if period is None:
        period = await period_service.get_upcoming_active(db)
    return PeriodOut.model_validate(period) if period else None
