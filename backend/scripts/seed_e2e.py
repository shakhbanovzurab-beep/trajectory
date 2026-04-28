"""Seed deterministic users and a sample product for end-to-end tests.

Usage: `python -m scripts.seed_e2e` from /root/trajectory/backend. Reads
DATABASE_URL from the env (or .env). Idempotent: safe to rerun.
"""

from __future__ import annotations

import asyncio
import logging
import uuid

from sqlalchemy import select

from app.database import async_session
from app.models.user import User
from app.services.auth_service import hash_password

logger = logging.getLogger(__name__)

SEED_USERS = [
    {"email": "e2e-free@trajectory.test", "password": "E2eSeed12345!", "is_pro": False},
    {"email": "e2e-pro@trajectory.test", "password": "E2eSeed12345!", "is_pro": True},
    {
        "email": "e2e-admin@trajectory.test", "password": "E2eSeed12345!",
        "is_pro": True, "is_admin": True,
    },
]


async def _ensure_user(session, spec: dict) -> None:
    existing = await session.execute(
        select(User).where(User.email == spec["email"])
    )
    if existing.scalar_one_or_none():
        return
    session.add(User(
        id=str(uuid.uuid4()),
        email=spec["email"],
        hashed_password=hash_password(spec["password"]),
        name=spec["email"].split("@")[0],
        is_verified=True,
        is_admin=bool(spec.get("is_admin")),
        subscription_plan="pro" if spec.get("is_pro") else "free",
    ))


async def main() -> None:
    async with async_session() as session:
        for spec in SEED_USERS:
            await _ensure_user(session, spec)
        await session.commit()
    logger.info("E2E seed complete: %d users ensured", len(SEED_USERS))


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    asyncio.run(main())
