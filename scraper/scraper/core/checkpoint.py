"""Checkpoint wrapper: opens a session, delegates to :class:`CheckpointRepo`, commits."""

from __future__ import annotations

from sqlalchemy.ext.asyncio import async_sessionmaker, AsyncSession

from scraper.db.engine import session_factory
from scraper.db.repositories import CheckpointRepo


class CheckpointManager:
    """All checkpoint reads/writes go through here — keeps callers session-free."""

    def __init__(self, factory: async_sessionmaker[AsyncSession] | None = None) -> None:
        self._factory = factory or session_factory()

    async def last_page(self, category: str) -> int:
        async with self._factory() as session:
            return await CheckpointRepo(session).last_page(category)

    async def advance(self, category: str, page: int, *, discovered_delta: int = 0) -> None:
        async with self._factory() as session:
            await CheckpointRepo(session).advance(category, page, discovered_delta=discovered_delta)
            await session.commit()

    async def bump_completed(self, category: str) -> None:
        async with self._factory() as session:
            await CheckpointRepo(session).bump_completed(category)
            await session.commit()
