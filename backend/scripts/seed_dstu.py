"""Сид: создаёт вуз ДГТУ и supeadmin. Запускать один раз после миграций.

Usage:
    python -m scripts.seed_dstu
"""

import asyncio

from sqlalchemy import delete, select

from app.config import get_settings
from app.db import SessionLocal
from app.models.channel import Channel
from app.models.university import University
from app.models.user import User, UserRole
from app.services.password import hash_password_sync


_DEFAULT_CHANNELS: tuple[dict, ...] = (
    {
        "slug": "dstu-important",
        "name": "Важное",
        "description": "Объявления администрации — важные новости платформы",
        "admin_only": True,
        "sort_order": 0,
        "icon": "megaphone",
    },
    {
        "slug": "dstu-general",
        "name": "Общий чат",
        "description": "Свободное обсуждение для всех студентов",
        "admin_only": False,
        "sort_order": 1,
        "icon": "hash",
    },
    {
        "slug": "dstu-course-2",
        "name": "2 курс бакалавриата",
        "description": "Чат студентов 2 курса бакалавриата",
        "admin_only": False,
        "sort_order": 2,
        "icon": "users",
    },
    {
        "slug": "dstu-course-3",
        "name": "3 курс бакалавриата",
        "description": "Чат студентов 3 курса бакалавриата",
        "admin_only": False,
        "sort_order": 3,
        "icon": "users",
    },
    {
        "slug": "dstu-course-4",
        "name": "4 курс бакалавриата",
        "description": "Чат студентов 4 курса бакалавриата",
        "admin_only": False,
        "sort_order": 4,
        "icon": "users",
    },
    {
        "slug": "dstu-master-1",
        "name": "1 курс магистратуры",
        "description": "Чат студентов 1 курса магистратуры",
        "admin_only": False,
        "sort_order": 5,
        "icon": "graduation",
    },
    {
        "slug": "dstu-master-2",
        "name": "2 курс магистратуры",
        "description": "Чат студентов 2 курса магистратуры",
        "admin_only": False,
        "sort_order": 6,
        "icon": "graduation",
    },
)

_LEGACY_SLUGS: tuple[str, ...] = (
    "dstu-announcements",
    "dstu-internships",
)


async def main() -> None:
    async with SessionLocal() as session:
        dstu = await _ensure_university(session)
        await _ensure_superadmin(session, dstu.id)
        await _ensure_community_channels(session, dstu.id)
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


async def _ensure_community_channels(session, university_id: int) -> None:
    del university_id  # каналы — глобальные, видимы всем университетам
    await session.execute(delete(Channel).where(Channel.slug.in_(_LEGACY_SLUGS)))
    for spec in _DEFAULT_CHANNELS:
        existing = await session.execute(select(Channel).where(Channel.slug == spec["slug"]))
        record = existing.scalar_one_or_none()
        if record is None:
            session.add(Channel(university_id=None, **spec))
            continue
        record.university_id = None
        record.name = spec["name"]
        record.description = spec["description"]
        record.admin_only = spec["admin_only"]
        record.sort_order = spec["sort_order"]
        record.icon = spec["icon"]


async def _ensure_superadmin(session, university_id: int) -> None:
    admin_email = "admin@traektoria.ru"
    existing = await session.execute(select(User).where(User.email == admin_email))
    if existing.scalar_one_or_none():
        return
    session.add(
        User(
            email=admin_email,
            password_hash=hash_password_sync(get_settings().admin_password),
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
