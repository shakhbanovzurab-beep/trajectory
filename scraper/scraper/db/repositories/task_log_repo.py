"""Durable task log — analytics + visibility into the queue."""

from __future__ import annotations

from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from scraper.db.orm import TaskLogRow
from scraper.enums import TaskStatus
from scraper.models.task import TaskPayload


class TaskLogRepo:
    """All reads/writes against the ``task_log`` table."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def record_enqueue(self, payload: TaskPayload) -> None:
        """Persist a newly enqueued task. Replays are absorbed by ON CONFLICT."""
        stmt = pg_insert(TaskLogRow).values(
            task_id=payload.task_id,
            kind=payload.kind.value,
            dedup_key=payload.dedup_key,
            url=payload.url,
            status=TaskStatus.QUEUED.value,
            attempt=payload.attempt,
        )
        await self._session.execute(stmt.on_conflict_do_nothing())

    async def set_status(
        self, task_id: str, status: TaskStatus, *, attempt: int | None = None, error: str | None = None
    ) -> None:
        """Update status, attempt counter and last error of a task."""
        row = await self._session.get(TaskLogRow, task_id)
        if row is None:
            return
        row.status = status.value
        if attempt is not None:
            row.attempt = attempt
        if error is not None:
            row.error = error
