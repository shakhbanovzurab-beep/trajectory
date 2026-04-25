"""API проверки доступности @username — для live-валидации в форме регистрации."""

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.services import username_service

router = APIRouter(prefix="/api/usernames", tags=["usernames"])


class UsernameCheckResponse(BaseModel):
    valid: bool
    available: bool


@router.get("/check", response_model=UsernameCheckResponse)
async def check(
    username: str = Query(..., min_length=1, max_length=64),
    session: AsyncSession = Depends(get_session),
) -> UsernameCheckResponse:
    normalized = username.strip().lower()
    valid = username_service.is_valid(normalized)
    if not valid:
        return UsernameCheckResponse(valid=False, available=False)
    available = await username_service.is_available(session, normalized)
    return UsernameCheckResponse(valid=True, available=available)
