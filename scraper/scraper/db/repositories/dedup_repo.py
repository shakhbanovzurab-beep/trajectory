"""Dedup index — fast "have we processed this (key, kind)" lookups."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from scraper.db.orm import DedupRow
from scraper.enums import TaskKind


class DedupRepo:
    """All reads/writes against the ``dedup_index`` table."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def seen(self, dedup_key: str, kind: TaskKind) -> bool:
        """Return ``True`` if ``(dedup_key, kind)`` has already been processed."""
        stmt = select(DedupRow.dedup_key).where(
            DedupRow.dedup_key == dedup_key, DedupRow.kind == kind.value
        )
        result = await self._session.execute(stmt)
        return result.first() is not None

    async def mark(self, dedup_key: str, kind: TaskKind, content_hash: str | None = None) -> None:
        """Record completion. Idempotent: no-op on duplicate insert."""
        stmt = pg_insert(DedupRow).values(
            dedup_key=dedup_key, kind=kind.value, content_hash=content_hash
        )
        await self._session.execute(stmt.on_conflict_do_nothing())
