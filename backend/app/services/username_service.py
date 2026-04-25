"""Валидация и проверка занятости @username."""

import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User

USERNAME_RE = re.compile(r"^[a-z][a-z0-9_]{2,29}$")
RESERVED = frozenset(
    {
        "admin",
        "administrator",
        "moderator",
        "support",
        "system",
        "root",
        "api",
        "auth",
        "login",
        "register",
        "logout",
        "user",
        "users",
        "me",
        "settings",
        "profile",
        "student",
        "employer",
        "company",
        "traektoria",
    }
)


def is_valid(username: str) -> bool:
    if not username or username in RESERVED:
        return False
    return bool(USERNAME_RE.match(username))


async def is_available(session: AsyncSession, username: str) -> bool:
    """Свободно если ник не занят — или занят неподтверждённым юзером
    (его регистрация будет вытеснена при следующем register_user)."""
    if not is_valid(username):
        return False
    result = await session.execute(
        select(User.is_email_verified).where(User.username == username)
    )
    row = result.scalar_one_or_none()
    if row is None:
        return True
    return not row
