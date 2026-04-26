"""6-значные коды подтверждения email.

При запросе кода: инвалидируем все прошлые неиспользованные коды юзера,
создаём новый, кладём envelope в ARQ. Код 6 цифр, TTL 15 минут, в БД
храним sha256-hash. Лимит на попытки (5) — после защищаем от bruteforce.
"""

from __future__ import annotations

import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.email_verification import EmailVerificationCode
from app.models.user import User
from app.services import email_service
from app.workers.tasks import email_tasks

_TTL = timedelta(minutes=15)
_MAX_ATTEMPTS = 5


def _hash(code: str) -> str:
    return hashlib.sha256(code.encode("utf-8")).hexdigest()


def _generate_code() -> str:
    # 000000–999999, всегда 6 цифр
    return f"{secrets.randbelow(1_000_000):06d}"


async def request_code(session: AsyncSession, user: User) -> None:
    if user.is_email_verified:
        raise HTTPException(status.HTTP_409_CONFLICT, "Email уже подтверждён")
    code = await _create_code_record(session, user.id)
    envelope = email_service.build_verification_code_email(user.email, code)
    await email_tasks.enqueue_email(envelope)


async def _create_code_record(session: AsyncSession, user_id: int) -> str:
    now = datetime.now(UTC)
    await session.execute(
        update(EmailVerificationCode)
        .where(
            EmailVerificationCode.user_id == user_id,
            EmailVerificationCode.used_at.is_(None),
        )
        .values(used_at=now)
    )
    code = _generate_code()
    session.add(
        EmailVerificationCode(
            user_id=user_id,
            code_hash=_hash(code),
            expires_at=now + _TTL,
        )
    )
    await session.commit()
    return code


async def request_code_detached(user_id: int, email: str) -> None:
    """Background-вариант: открывает свою сессию, не держит response."""
    from app.db import SessionLocal  # локальный импорт — избегаем цикла

    async with SessionLocal() as session:
        code = await _create_code_record(session, user_id)
    envelope = email_service.build_verification_code_email(email, code)
    await email_tasks.enqueue_email(envelope)


async def verify_code(session: AsyncSession, user: User, code: str) -> User:
    if user.is_email_verified:
        return user
    code_norm = code.strip()
    if not code_norm.isdigit() or len(code_norm) != 6:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Неверный формат кода")
    result = await session.execute(
        select(EmailVerificationCode)
        .where(
            EmailVerificationCode.user_id == user.id,
            EmailVerificationCode.used_at.is_(None),
        )
        .order_by(EmailVerificationCode.id.desc())
        .limit(1)
    )
    record = result.scalar_one_or_none()
    if record is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Код не запрошен")
    now = datetime.now(UTC)
    if record.expires_at.timestamp() < now.timestamp():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Код истёк")
    if record.attempts >= _MAX_ATTEMPTS:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Слишком много попыток")
    if record.code_hash != _hash(code_norm):
        record.attempts += 1
        await session.commit()
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Неверный код")
    record.used_at = now
    user.is_email_verified = True
    await session.commit()
    await session.refresh(user)
    return user
