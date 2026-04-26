"""API проверки доступности @username — для live-валидации и autocomplete."""

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models.user import User
from app.schemas.channel import UserSearchResult
from app.services import username_service
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/api/usernames", tags=["usernames"])

_SEARCH_LIMIT = 8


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


@router.get("/search", response_model=list[UserSearchResult])
async def search(
    q: str = Query(..., min_length=1, max_length=64),
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> list[UserSearchResult]:
    """Префиксный поиск по username — для @-mention autocomplete.

    Только активные юзеры; если у текущего есть `university_id` —
    ограничиваемся тем же вузом (не утекаем кросс-tenant).
    """
    prefix = q.strip().lower()
    if not prefix:
        return []
    safe_prefix = prefix.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    query = select(User.id, User.username, User.full_name).where(
        User.is_active.is_(True),
        User.username.is_not(None),
        User.username.like(f"{safe_prefix}%", escape="\\"),
        User.id != current.id,
    )
    if current.university_id is not None:
        query = query.where(User.university_id == current.university_id)
    query = query.order_by(User.username).limit(_SEARCH_LIMIT)
    result = await session.execute(query)
    return [
        UserSearchResult(id=row[0], username=row[1], full_name=row[2] or "")
        for row in result
    ]
