"""Сид: создаёт вуз ДГТУ и supeadmin. Запускать один раз после миграций.

Usage:
    python -m scripts.seed_dstu
"""

import asyncio

from sqlalchemy import select

from app.config import get_settings
from app.db import SessionLocal
from app.models.university import University
from app.models.user import User, UserRole
from app.services.password import hash_password


async def main() -> None:
    async with SessionLocal() as session:
        dstu = await _ensure_university(session)
        await _ensure_superadmin(session, dstu.id)
        await session.commit()
    print("Seed готов.")


async def _ensure_university(session) -> University:
    existing = await session.execute(select(University).where(University.slug == "dstu"))
    university = existing.scalar_one_or_none()
    if university:
        return university
    university = University(
        slug="dstu",
        name="Донской государственный технический университет",
        city="Ростов-на-Дону",
        domain="donstu.ru",
    )
    session.add(university)
    await session.flush()
    return university


async def _ensure_superadmin(session, university_id: int) -> None:
    admin_email = "admin@traektoria.ru"
    existing = await session.execute(select(User).where(User.email == admin_email))
    if existing.scalar_one_or_none():
        return
    session.add(
        User(
            email=admin_email,
            password_hash=hash_password(get_settings().admin_password),
            full_name="Super Admin",
            role=UserRole.superadmin,
            university_id=university_id,
            is_active=True,
            is_email_verified=True,
            onboarding_completed=True,
        )
    )


if __name__ == "__main__":
    asyncio.run(main())
