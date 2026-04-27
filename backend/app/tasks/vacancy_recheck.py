"""Stale-recheck: mark vacancies silently removed from HH as archived.

Parser only sees vacancies that appear in HH search. A vacancy that gets
archived after we saved it never comes back, so its ``archived`` flag stays
False until the 30-day published_at cutoff. This task re-checks stale HH rows
directly by id and flips the flag when HH returns 404 or archived=true.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta

import httpx
from sqlalchemy import select, update

from app.database import async_session
from app.models.vacancy import Vacancy
from app.parser.hh_client import hh_client

logger = logging.getLogger(__name__)

_BATCH_SIZE = 200
_CONCURRENCY = 5


async def _pick_stale_ids() -> list[str]:
    """Active HH vacancies not touched in the last 24h."""
    cutoff = datetime.utcnow() - timedelta(hours=24)
    async with async_session() as db:
        rows = await db.execute(
            select(Vacancy.id)
            .where(
                Vacancy.archived.is_(False),
                Vacancy.source == "hh",
                Vacancy.updated_at < cutoff,
            )
            .limit(_BATCH_SIZE)
        )
        return [r[0] for r in rows.fetchall()]


async def _mark_archived(ids: list[str]) -> int:
    if not ids:
        return 0
    async with async_session() as db:
        result = await db.execute(
            update(Vacancy)
            .where(Vacancy.id.in_(ids))
            .values(archived=True, updated_at=datetime.utcnow())
        )
        await db.commit()
        return result.rowcount


async def _touch_active(ids: list[str]) -> None:
    """Bump updated_at so we don't re-check active ones every run."""
    if not ids:
        return
    async with async_session() as db:
        await db.execute(
            update(Vacancy)
            .where(Vacancy.id.in_(ids))
            .values(updated_at=datetime.utcnow())
        )
        await db.commit()


async def _check_one(
    client: httpx.AsyncClient, vid: str, sem: asyncio.Semaphore
) -> tuple[str, bool | None]:
    async with sem:
        status = await hh_client.check_vacancy_archived(client, vid)
    return vid, status


async def recheck_stale_vacancies() -> None:
    """Re-check stale HH vacancies and flip ``archived`` where needed."""
    ids = await _pick_stale_ids()
    if not ids:
        logger.info("recheck_stale: no stale vacancies")
        return

    logger.info("recheck_stale: checking %d stale vacancies", len(ids))
    sem = asyncio.Semaphore(_CONCURRENCY)
    async with httpx.AsyncClient() as client:
        results = await asyncio.gather(*[_check_one(client, vid, sem) for vid in ids])

    to_archive = [vid for vid, st in results if st is True]
    still_active = [vid for vid, st in results if st is False]
    archived = await _mark_archived(to_archive)
    await _touch_active(still_active)
    logger.info(
        "recheck_stale: archived=%d, still_active=%d, skipped=%d",
        archived,
        len(still_active),
        len(results) - len(to_archive) - len(still_active),
    )
