"""Re-classify all existing vacancies using improved heuristics + DeepSeek AI."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime

from sqlalchemy import select

from app.database import async_session
from app.models.vacancy import Vacancy
from app.services.direction_classifier import (
    _classify_batch_deepseek,
    _heuristic_classify,
)
from app.services.cache_service import cache_delete_pattern

logger = logging.getLogger(__name__)

reclassify_status: dict = {
    "status": "idle",
    "total": 0,
    "heuristic_changed": 0,
    "ai_changed": 0,
    "errors": 0,
    "last_run": None,
}


async def run_reclassify() -> None:
    """Re-classify all active vacancies: heuristic pass then AI pass."""
    # Wait for parsers to finish to avoid deadlocks
    from app.parser.parser import parser_status
    from app.parser.dsj_parser import dsj_parser_status
    for _ in range(120):  # wait up to 10 minutes
        if parser_status["status"] != "running" and dsj_parser_status["status"] != "running":
            break
        await asyncio.sleep(5)

    reclassify_status["status"] = "running"
    reclassify_status["heuristic_changed"] = 0
    reclassify_status["ai_changed"] = 0
    reclassify_status["errors"] = 0

    try:
        await _heuristic_pass()
        await _ai_pass()
        for pat in ["stats:*", "analytics:*", "vacancy:*"]:
            await cache_delete_pattern(pat)
        reclassify_status["status"] = "completed"
        reclassify_status["last_run"] = datetime.utcnow().isoformat()
        logger.info("Reclassify completed: %s", reclassify_status)
    except Exception:
        reclassify_status["status"] = "failed"
        logger.exception("Reclassify failed")


async def _heuristic_pass() -> None:
    """Pass 1: re-run improved heuristics on all vacancies."""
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
    logger.info("Reclassify heuristic pass: %d vacancies", len(rows))

    updates: list[tuple[str, str]] = []
    for vid, title, skills, desc, old_dir in rows:
        new_dir, _score, _conf = _heuristic_classify(
            title, desc or "", skills or [], None,
        )
        if new_dir != old_dir:
            updates.append((vid, new_dir))

    await _apply_updates(updates)
    reclassify_status["heuristic_changed"] = len(updates)
    logger.info("Heuristic pass: changed %d directions", len(updates))


async def _ai_pass() -> None:
    """Pass 2: send low-confidence vacancies to DeepSeek for classification."""
    async with async_session() as session:
        result = await session.execute(
            select(
                Vacancy.id, Vacancy.title,
                Vacancy.key_skills, Vacancy.description,
                Vacancy.direction,
            ).where(Vacancy.archived == False)
        )
        rows = result.fetchall()

    uncertain = []
    for vid, title, skills, desc, current_dir in rows:
        _dir, _score, confident = _heuristic_classify(
            title, desc or "", skills or [], None,
        )
        if not confident:
            uncertain.append({
                "vacancy_id": vid,
                "title": title,
                "skills": skills or [],
                "desc": desc or "",
                "current_dir": current_dir,
            })

    if not uncertain:
        logger.info("AI pass: no uncertain vacancies")
        return

    logger.info("AI pass: %d uncertain vacancies", len(uncertain))
    updates: list[tuple[str, str]] = []

    for batch_start in range(0, len(uncertain), 20):
        batch = uncertain[batch_start:batch_start + 20]
        items = [
            {"idx": i, "title": v["title"], "skills": v["skills"], "desc": v["desc"]}
            for i, v in enumerate(batch)
        ]
        try:
            ai_results = await _classify_batch_deepseek(items)
        except Exception:
            reclassify_status["errors"] += 1
            logger.exception("AI batch failed at offset %d", batch_start)
            continue

        for local_idx, direction in ai_results.items():
            if 0 <= local_idx < len(batch):
                vid = batch[local_idx]["vacancy_id"]
                if direction != batch[local_idx]["current_dir"]:
                    updates.append((vid, direction))

        await asyncio.sleep(0.5)

    await _apply_updates(updates)
    reclassify_status["ai_changed"] = len(updates)
    logger.info("AI pass: changed %d directions", len(updates))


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
