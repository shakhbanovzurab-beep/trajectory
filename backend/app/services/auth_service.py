"""Регистрация, логин, ротация refresh-токенов, текущий пользователь."""

import logging

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models.auth_refresh import AuthRefreshToken
from app.models.tenant_bucket import TenantBucket
from app.models.university import University
from app.models.user import User, UserRole
from app.schemas.auth import RegisterRequest, TokenResponse
from app.services import timeweb_service, username_service
from app.services.jwt_service import (
    create_access_token,
    decode_access_token,
    generate_refresh_token,
    hash_refresh_token,
    refresh_token_expiry,
)
from app.services.password import hash_password, verify_password

logger = logging.getLogger(__name__)

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)


async def _find_university(session: AsyncSession, slug: str | None) -> int | None:
    if not slug:
        return None
    result = await session.execute(select(University).where(University.slug == slug))
    university = result.scalar_one_or_none()
    return university.id if university else None


_PUBLIC_REGISTRATION_ROLES = frozenset({UserRole.student, UserRole.employer})


def _normalize_username(raw: str | None, role: UserRole) -> str | None:
    if not raw:
        if role == UserRole.student:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Укажите @username")
        return None
    normalized = raw.strip().lower()
    if not username_service.is_valid(normalized):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Невалидный @username")
    return normalized


async def _release_unverified_email(session: AsyncSession, email: str) -> None:
    """Если email занят неподтверждённым юзером — удаляем его (CASCADE).

    Подтверждённый аккаунт реально владеет email. Неподтверждённый ещё нет —
    «залипшая» регистрация не должна блокировать новую попытку с тем же email.
    """
    result = await session.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if user is None:
        return
    if user.is_email_verified:
        raise HTTPException(status.HTTP_409_CONFLICT, "Email уже зарегистрирован")
    await _delete_user(session, user)


async def _release_unverified_username(session: AsyncSession, username: str | None) -> None:
    if username is None:
        return
    result = await session.execute(select(User).where(User.username == username))
    user = result.scalar_one_or_none()
    if user is None:
        return
    if user.is_email_verified:
        raise HTTPException(status.HTTP_409_CONFLICT, "@username уже занят")
    await _delete_user(session, user)


async def _delete_user(session: AsyncSession, user: User) -> None:
    """Удалить юзера + best-effort снос его TenantBucket на Timeweb."""
    bucket_result = await session.execute(
        select(TenantBucket).where(TenantBucket.user_id == user.id)
    )
    bucket = bucket_result.scalar_one_or_none()
    if bucket and bucket.bucket_external_id:
        try:
            timeweb_service.deprovision_bucket(bucket.bucket_external_id)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Не удалось удалить Timeweb-бакет %s: %s", bucket.bucket_name, exc)
    await session.delete(user)
    await session.commit()


async def register_user(session: AsyncSession, data: RegisterRequest) -> User:
    role = UserRole(data.role)
    if role not in _PUBLIC_REGISTRATION_ROLES:
        # Defense-in-depth поверх Pydantic: привилегированные роли выдаются
        # только через admin-эндпоинт под аутентификацией суперадмина.
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Роль недоступна для регистрации")
    username = _normalize_username(data.username, role)
    await _release_unverified_email(session, data.email)
    await _release_unverified_username(session, username)
    university_id = await _find_university(session, data.university_slug)
    user = User(
        email=data.email,
        username=username,
        password_hash=await hash_password(data.password),
        full_name=data.full_name,
        role=role,
        university_id=university_id,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


async def authenticate(session: AsyncSession, login: str, password: str) -> User:
    # Логин может быть email-ом или @username (с/без префикса @).
    identifier = login.strip()
    username_candidate = identifier.lstrip("@").lower()
    result = await session.execute(
        select(User).where(
            or_(User.email == identifier, User.username == username_candidate)
        )
    )
    user = result.scalar_one_or_none()
    if user is None or not await verify_password(password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Неверный логин или пароль")
    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Аккаунт отключён")
    return user


async def issue_tokens(session: AsyncSession, user: User) -> TokenResponse:
    access = create_access_token(user.id, user.role.value, user.university_id)
    plain, token_hash = generate_refresh_token()
    session.add(
        AuthRefreshToken(
            user_id=user.id,
            token_hash=token_hash,
            expires_at=refresh_token_expiry(),
        )
    )
    await session.commit()
    return TokenResponse(access_token=access, refresh_token=plain)


async def rotate_refresh(session: AsyncSession, plain: str) -> TokenResponse:
    token_hash = hash_refresh_token(plain)
    result = await session.execute(
        select(AuthRefreshToken).where(AuthRefreshToken.token_hash == token_hash)
    )
    record = result.scalar_one_or_none()
    if record is None or record.revoked:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Невалидный refresh-токен")
    if record.expires_at.timestamp() < __import__("time").time():
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Refresh-токен истёк")
    record.revoked = True
    user = await session.get(User, record.user_id)
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Пользователь недоступен")
    await session.flush()
    return await issue_tokens(session, user)


async def revoke_all_refresh(session: AsyncSession, user_id: int) -> None:
    result = await session.execute(
        select(AuthRefreshToken).where(
            AuthRefreshToken.user_id == user_id, AuthRefreshToken.revoked.is_(False)
        )
    )
    for record in result.scalars():
        record.revoked = True
    await session.commit()


async def get_current_user(
    token: str | None = Depends(oauth2_scheme),
    session: AsyncSession = Depends(get_session),
) -> User:
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Требуется авторизация")
    payload = decode_access_token(token)
    if payload is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Невалидный токен")
    user_id = int(payload["sub"])
    user = await session.get(User, user_id)
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Пользователь недоступен")
    return user


def require_roles(*roles: UserRole):
    async def guard(current: User = Depends(get_current_user)) -> User:
        if current.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Недостаточно прав")
        return current

    return guard
