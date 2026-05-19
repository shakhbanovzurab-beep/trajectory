"""Discovery checkpoint — last fully-emitted page per category."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from scraper.db.orm import CheckpointRow


class CheckpointRepo:
    """All reads/writes against the ``crawl_checkpoints`` table."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get(self, category: str) -> CheckpointRow | None:
        """Return the checkpoint row for ``category`` or ``None``."""
        result = await self._session.execute(
            select(CheckpointRow).where(CheckpointRow.category == category)
        )
        return result.scalar_one_or_none()

    async def last_page(self, category: str) -> int:
        """Return the highest fully-emitted page; 0 means "fresh crawl"."""
        row = await self.get(category)
        return row.last_page if row else 0

    async def advance(self, category: str, page: int, *, discovered_delta: int = 0) -> None:
        """Bump ``last_page`` and the discovered counter for ``category``.

        Uses INSERT ON CONFLICT so the first call seeds the row.
        """
        stmt = pg_insert(CheckpointRow).values(
            category=category, last_page=page, discovered_cnt=discovered_delta
        )
        await self._session.execute(
            stmt.on_conflict_do_update(
                index_elements=[CheckpointRow.category],
                set_={
                    "last_page": stmt.excluded.last_page,
                    "discovered_cnt": CheckpointRow.discovered_cnt + discovered_delta,
                },
            )
        )

    async def bump_completed(self, category: str) -> None:
        """Increment ``completed_cnt`` by one — called when an article reaches COMPLETE."""
        row = await self.get(category)
        if row is None:
            stmt = pg_insert(CheckpointRow).values(category=category, completed_cnt=1)
            await self._session.execute(stmt.on_conflict_do_nothing())
            return
        row.completed_cnt = row.completed_cnt + 1
