"""Dedup wrapper: opens a session, delegates to :class:`DedupRepo`, commits."""

from __future__ import annotations

from sqlalchemy.ext.asyncio import async_sessionmaker, AsyncSession

from scraper.db.engine import session_factory
from scraper.db.repositories import DedupRepo
from scraper.enums import TaskKind


class Deduplicator:
    """Single-call façade around :class:`DedupRepo` with its own session."""

    def __init__(self, factory: async_sessionmaker[AsyncSession] | None = None) -> None:
        self._factory = factory or session_factory()

    async def seen(self, dedup_key: str, kind: TaskKind) -> bool:
        async with self._factory() as session:
            return await DedupRepo(session).seen(dedup_key, kind)

    async def mark(self, dedup_key: str, kind: TaskKind, content_hash: str | None = None) -> None:
        async with self._factory() as session:
            await DedupRepo(session).mark(dedup_key, kind, content_hash)
            await session.commit()
