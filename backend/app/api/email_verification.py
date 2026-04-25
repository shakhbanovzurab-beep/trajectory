"""Email-верификация: отправка 6-значного кода + проверка."""

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models.user import User
from app.schemas.auth import UserPublic
from app.services import email_verification_service
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/api/auth/email", tags=["auth"])


class VerifyCodeRequest(BaseModel):
    code: str = Field(min_length=6, max_length=6)


@router.post("/send-code", status_code=status.HTTP_204_NO_CONTENT)
async def send_code(
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> None:
    await email_verification_service.request_code(session, current)


@router.post("/verify-code", response_model=UserPublic)
async def verify_code(
    data: VerifyCodeRequest,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> User:
    return await email_verification_service.verify_code(session, current, data.code)
