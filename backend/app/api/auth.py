"""Эндпоинты email/password-аутентификации."""

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models.user import User
from app.schemas.auth import (
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserPublic,
)
from app.services import auth_service, email_verification_service, password_reset_service

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(
    data: RegisterRequest, session: AsyncSession = Depends(get_session)
) -> TokenResponse:
    user = await auth_service.register_user(session, data)
    # Сразу шлём 6-значный код подтверждения на указанный email.
    # Email-перечисление через timing невозможно: register уже сам по
    # себе раскрывает «email занят» 409-кодом, так что отдельной защиты
    # не нужно.
    await email_verification_service.request_code(session, user)
    return await auth_service.issue_tokens(session, user)


@router.post("/login", response_model=TokenResponse)
async def login(
    data: LoginRequest, session: AsyncSession = Depends(get_session)
) -> TokenResponse:
    user = await auth_service.authenticate(session, data.email, data.password)
    return await auth_service.issue_tokens(session, user)


@router.post("/refresh", response_model=TokenResponse)
async def refresh(
    data: RefreshRequest, session: AsyncSession = Depends(get_session)
) -> TokenResponse:
    return await auth_service.rotate_refresh(session, data.refresh_token)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    session: AsyncSession = Depends(get_session),
    current: User = Depends(auth_service.get_current_user),
) -> None:
    await auth_service.revoke_all_refresh(session, current.id)


@router.get("/me", response_model=UserPublic)
async def me(current: User = Depends(auth_service.get_current_user)) -> User:
    return current


@router.post("/forgot-password", response_model=ForgotPasswordResponse)
async def forgot_password(
    data: ForgotPasswordRequest, session: AsyncSession = Depends(get_session)
) -> ForgotPasswordResponse:
    dev_token = await password_reset_service.request_reset(session, data.email)
    return ForgotPasswordResponse(
        message="Если такой email зарегистрирован — мы отправили ссылку для сброса.",
        dev_token=dev_token,
    )


@router.post("/reset-password", response_model=TokenResponse)
async def reset_password(
    data: ResetPasswordRequest, session: AsyncSession = Depends(get_session)
) -> TokenResponse:
    user = await password_reset_service.consume_reset(session, data.token, data.new_password)
    return await auth_service.issue_tokens(session, user)
