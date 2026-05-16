"""Re-classify all existing vacancies with the construction heuristic."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime

from sqlalchemy import select

from app.database import async_session
from app.models.vacancy import Vacancy
from app.services.direction_classifier import heuristic_classify_construction
from app.services.cache_service import cache_delete_pattern

logger = logging.getLogger(__name__)

reclassify_status: dict = {
    "status": "idle",
    "total": 0,
    "heuristic_changed": 0,
    "errors": 0,
    "last_run": None,
}


async def run_reclassify() -> None:
    """Re-classify all active vacancies with the construction heuristic."""
    # Wait for the parser to finish to avoid deadlocks.
    from app.parser.parser import parser_status
    for _ in range(120):  # wait up to 10 minutes
        if parser_status["status"] != "running":
            break
        await asyncio.sleep(5)

    reclassify_status["status"] = "running"
    reclassify_status["heuristic_changed"] = 0
    reclassify_status["errors"] = 0

    try:
        await _heuristic_pass()
        for pat in ["stats:*", "analytics:*", "vacancy:*"]:
            await cache_delete_pattern(pat)
        reclassify_status["status"] = "completed"
        reclassify_status["last_run"] = datetime.utcnow().isoformat()
        logger.info("Reclassify completed: %s", reclassify_status)
    except Exception:
        reclassify_status["status"] = "failed"
        logger.exception("Reclassify failed")


async def _heuristic_pass() -> None:
    """Re-run the construction heuristic on every active vacancy."""
    async with async_session() as session:
        result = await session.execute(
            select(
                Vacancy.id, Vacancy.title,
                Vacancy.key_skills, Vacancy.description,
                Vacancy.direction,
            ).where(Vacancy.archived == False)
        )
        rows = result.fetchall()

    reclassify_status["total"] = len(rows)
    logger.info("Reclassify: %d vacancies", len(rows))

    updates: list[tuple[str, str]] = []
    for vid, title, skills, desc, old_dir in rows:
        new_dir, _score, _conf = heuristic_classify_construction(
            title, desc or "", skills or [], None,
        )
        if new_dir != old_dir:
            updates.append((vid, new_dir))

    await _apply_updates(updates)
    reclassify_status["heuristic_changed"] = len(updates)
    logger.info("Reclassify: changed %d directions", len(updates))


async def _apply_updates(updates: list[tuple[str, str]]) -> None:
    """Batch-update vacancy directions in DB."""
    if not updates:
        return
    now = datetime.utcnow()
    for batch_start in range(0, len(updates), 200):
        batch = updates[batch_start:batch_start + 200]
        async with async_session() as session:
            for vid, direction in batch:
                await session.execute(
                    Vacancy.__table__.update()
                    .where(Vacancy.__table__.c.id == vid)
                    .values(direction=direction, updated_at=now)
                )
            await session.commit()
