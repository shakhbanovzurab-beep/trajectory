"""Сброс пароля: запрос → одноразовый токен → смена пароля.

В dev-режиме (env != production) plain-токен также возвращается напрямую
в API ответе — для удобства ручного тестирования. В prod надо подключить
email-сервис (Mailgun) и убрать поле `dev_token` из ответа.
"""

import asyncio
import hashlib
import logging
import secrets
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models.auth_refresh import AuthRefreshToken
from app.models.password_reset import PasswordResetToken
from app.models.user import User
from app.services import email_service
from app.services.password import hash_password
from app.workers.tasks import email_tasks

logger = logging.getLogger(__name__)

_TTL = timedelta(hours=1)
# Минимальная задержка ответа /forgot-password — выравниваем тайминги между
# веткой «email найден» (DB INSERT + commit) и «email неизвестен» (только SELECT)
# чтобы исключить email enumeration по latency.
_RESPONSE_FLOOR_MS = 250


async def _floor_response_time(elapsed_ms: float) -> None:
    remaining = (_RESPONSE_FLOOR_MS - elapsed_ms) / 1000
    if remaining > 0:
        await asyncio.sleep(remaining)


def _hash(plain: str) -> str:
    return hashlib.sha256(plain.encode("utf-8")).hexdigest()


async def request_reset(session: AsyncSession, email: str) -> str | None:
    """Создаёт токен для пользователя с указанным email.

    Возвращает plain-токен в dev (для ручного тестирования). В prod —
    None (токен уходит только по email). Email enumeration защищаем
    constant-time floor; предыдущие неиспользованные токены того же
    юзера инвалидируются (см. фикс security-review).
    """
    settings = get_settings()
    started = datetime.now(UTC)
    result = await session.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if user is None or not user.is_active:
        await _floor_response_time((datetime.now(UTC) - started).total_seconds() * 1000)
        return None
    now = datetime.now(UTC)
    await session.execute(
        update(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    plain = secrets.token_urlsafe(32)
    session.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=_hash(plain),
            expires_at=now + _TTL,
        )
    )
    await session.commit()
    reset_url = f"{settings.frontend_url}/reset-password/{plain}"
    envelope = email_service.build_password_reset_email(user.email, reset_url)
    await email_tasks.enqueue_email(envelope)
    logger.info("Password reset email queued for user_id=%s", user.id)
    await _floor_response_time((datetime.now(UTC) - started).total_seconds() * 1000)
    return plain if settings.env != "production" else None


async def consume_reset(session: AsyncSession, token: str, new_password: str) -> User:
    """Меняет пароль по токену и сразу инвалидирует все refresh-токены пользователя."""
    result = await session.execute(
        select(PasswordResetToken).where(PasswordResetToken.token_hash == _hash(token))
    )
    record = result.scalar_one_or_none()
    if record is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Невалидный токен")
    now = datetime.now(UTC)
    if record.used_at is not None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Токен уже использован")
    if record.expires_at.timestamp() < now.timestamp():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Токен истёк")
    user = await session.get(User, record.user_id)
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Пользователь недоступен")
    user.password_hash = await hash_password(new_password)
    record.used_at = now
    refresh_result = await session.execute(
        select(AuthRefreshToken).where(
            AuthRefreshToken.user_id == user.id, AuthRefreshToken.revoked.is_(False)
        )
    )
    for rt in refresh_result.scalars():
        rt.revoked = True
    await session.commit()
    await session.refresh(user)
    return user
