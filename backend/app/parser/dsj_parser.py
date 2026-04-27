"""Parser for datasciencejobs.com — collects, translates, and upserts vacancies."""

import asyncio
import hashlib
import logging
import re
from datetime import datetime, timedelta

import httpx
from sqlalchemy import select, delete
from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.database import async_session
from app.models.vacancy import Vacancy
from app.parser.dsj_client import dsj_client, DSJ_CATEGORIES, DSJ_BASE
from app.parser.dsj_html_parser import (
    parse_listing_page, parse_job_detail, has_next_page,
)
from app.services.direction_classifier import (
    classify_direction, _classify_batch_deepseek, _heuristic_classify,
)
from app.services.translation_service import translate_in_batches
from app.services.cache_service import cache_delete_pattern


logger = logging.getLogger(__name__)

MAX_PAGES_PER_CATEGORY = 10
UPSERT_BATCH_SIZE = 50
DELAY_BETWEEN_PAGES = 2

dsj_parser_status: dict = {
    "status": "idle",
    "last_run": None,
    "vacancies_found": 0,
    "vacancies_saved": 0,
    "errors": 0,
}


def _make_id(job_path: str) -> str:
    slug = job_path.rstrip("/").rsplit("/", 1)[-1]
    if slug:
        return f"dsj_{slug}"
    return f"dsj_{hashlib.sha256(job_path.encode()).hexdigest()[:12]}"


# ── Phase 1 ─────────────────────────────────────────────────


async def _collect_job_paths(client: httpx.AsyncClient) -> dict[str, str]:
    """Crawl category listing pages; return {path: direction_hint}."""
    job_hints: dict[str, str] = {}

    for category_slug, direction_hint in DSJ_CATEGORIES:
        page = 1
        while page <= MAX_PAGES_PER_CATEGORY:
            logger.info("DSJ listing: %s page %d", category_slug, page)
            html = await dsj_client.list_category(client, category_slug, page)
            if not html:
                break
            stubs = parse_listing_page(html)
            if not stubs:
                break
            for stub in stubs:
                path = stub["path"]
                if path not in job_hints:
                    job_hints[path] = direction_hint
            if not has_next_page(html):
                break
            page += 1
            await asyncio.sleep(DELAY_BETWEEN_PAGES)

    return job_hints


# ── Phase 2 ─────────────────────────────────────────────────


async def _get_fresh_dsj_ids() -> set[str]:
    async with async_session() as db:
        cutoff = datetime.utcnow() - timedelta(hours=12)
        result = await db.execute(
            select(Vacancy.id).where(
                Vacancy.source == "dsj",
                Vacancy.updated_at >= cutoff,
            )
        )
        return {row[0] for row in result.fetchall()}


# ── Phase 3 ─────────────────────────────────────────────────


async def _fetch_details(
    client: httpx.AsyncClient, paths: list[str], job_hints: dict[str, str],
) -> tuple[list[dict], list[str]]:
    raw_items: list[dict] = []
    expired_ids: list[str] = []

    for i, path in enumerate(paths):
        html = await dsj_client.get_job_detail(client, path)
        if not html:
            dsj_parser_status["errors"] += 1
            continue
        detail = parse_job_detail(html)
        if not detail:
            expired_ids.append(_make_id(path))
            continue

        vacancy_id = _make_id(path)
        hint = job_hints.get(path)
        title_en = detail["title"]
        desc_en = detail["description"]
        desc_plain = re.sub(r"<[^>]+>", " ", desc_en)

        direction = classify_direction(title_en, desc_plain, detail["key_skills"], hint)
        salary_from = detail["salary_from"]
        salary_to = detail["salary_to"]
        dsj_url = f"{DSJ_BASE}{path}" if path.startswith("/") else path
        url = detail.get("apply_url") or dsj_url

        raw_items.append({
            "id": vacancy_id,
            "title_en": title_en,
            "description_en": desc_en,
            "title": title_en,
            "description": desc_en,
            "company": detail["company"],
            "employer_id": None,
            "employer_url": None,
            "employer_logo": None,
            "source": "dsj",
            "created_by": None,
            "salary_from": salary_from,
            "salary_to": salary_to,
            "salary_currency": "USD",
            "salary_gross": False,
            "salary_period": "year",
            "experience": detail["experience"],
            "key_skills": detail["key_skills"],
            "area": detail["location"],
            "published_at": detail["published_at"],
            "url": url,
            "direction": direction,
            "archived": False,
            "created_at": datetime.utcnow(),
            "updated_at": datetime.utcnow(),
        })

        if (i + 1) % 20 == 0:
            logger.info("DSJ details: %d/%d fetched", i + 1, len(paths))
        await asyncio.sleep(1)

    return raw_items, expired_ids


# ── Phase 3a: Delete expired ───────────────────────────────


async def _delete_expired(expired_ids: list[str]) -> int:
    """Remove expired DSJ vacancies from the database."""
    if not expired_ids:
        return 0
    async with async_session() as db:
        result = await db.execute(
            delete(Vacancy).where(Vacancy.id.in_(expired_ids))
        )
        await db.commit()
        return result.rowcount


# ── Phase 3b: Summarize EN → RU ────────────────────────────


def _strip_html(text: str) -> str:
    return re.sub(r"<[^>]+>", " ", text).strip()


async def _translate_items(items: list[dict]) -> list[dict]:
    to_translate = [
        {"title": it["title_en"], "description": _strip_html(it["description_en"])}
        for it in items
    ]
    translated = await translate_in_batches(to_translate, batch_size=8)
    for item, tr in zip(items, translated):
        item["title"] = tr.get("title", item["title_en"])
        item["description"] = tr.get("description", item["description_en"])
    return items


# ── Phase 4: Upsert ────────────────────────────────────────


async def _upsert_batch(batch: list[dict]) -> int:
    async with async_session() as db:
        stmt = pg_insert(Vacancy).values(batch)
        stmt = stmt.on_conflict_do_update(
            index_elements=["id"],
            set_={
                "title": stmt.excluded.title,
                "company": stmt.excluded.company,
                "salary_from": stmt.excluded.salary_from,
                "salary_to": stmt.excluded.salary_to,
                "salary_currency": stmt.excluded.salary_currency,
                "salary_gross": stmt.excluded.salary_gross,
                "salary_period": stmt.excluded.salary_period,
                "experience": stmt.excluded.experience,
                "key_skills": stmt.excluded.key_skills,
                "description": stmt.excluded.description,
                "area": stmt.excluded.area,
                "published_at": stmt.excluded.published_at,
                "url": stmt.excluded.url,
                "direction": stmt.excluded.direction,
                "archived": stmt.excluded.archived,
                "updated_at": stmt.excluded.updated_at,
                "title_en": stmt.excluded.title_en,
                "description_en": stmt.excluded.description_en,
                "source": stmt.excluded.source,
            },
        )
        await db.execute(stmt)
        await db.commit()
    return len(batch)


async def _save_and_clear_cache(raw_items: list[dict]) -> int:
    """Upsert items in batches and clear related caches."""
    saved = 0
    for i in range(0, len(raw_items), UPSERT_BATCH_SIZE):
        batch = raw_items[i: i + UPSERT_BATCH_SIZE]
        try:
            saved += await _upsert_batch(batch)
            dsj_parser_status["vacancies_saved"] = saved
        except Exception as exc:
            logger.error("DSJ upsert batch failed: %s", exc)
            dsj_parser_status["errors"] += 1

    for pattern in ["stats:*", "analytics:*", "vacancy:*", "skill_graph*"]:
        await cache_delete_pattern(pattern)
    return saved


# ── Phase 5: AI reclassify uncertain ──────────────────────


async def _ai_reclassify_dsj() -> None:
    """Re-classify uncertain DSJ vacancies via DeepSeek AI."""
    async with async_session() as db:
        result = await db.execute(
            select(Vacancy.id, Vacancy.title, Vacancy.key_skills, Vacancy.description)
            .where(Vacancy.source == "dsj", Vacancy.archived == False)
        )
        rows = result.fetchall()

    uncertain: list[dict] = []
    for vid, title, skills, desc in rows:
        _dir, _score, confident = _heuristic_classify(
            title, desc or "", skills or [], None,
        )
        if not confident:
            uncertain.append({
                "vacancy_id": vid, "idx": len(uncertain),
                "title": title, "skills": skills or [], "desc": desc or "",
            })

    if not uncertain:
        return

    logger.info("DSJ AI reclassify: %d uncertain vacancies", len(uncertain))
    updated = 0
    for batch_start in range(0, len(uncertain), 20):
        batch = uncertain[batch_start:batch_start + 20]
        items = [
            {"idx": i, "title": v["title"], "skills": v["skills"], "desc": v["desc"]}
            for i, v in enumerate(batch)
        ]
        ai_results = await _classify_batch_deepseek(items)
        if not ai_results:
            continue
        async with async_session() as db:
            for local_idx, direction in ai_results.items():
                if 0 <= local_idx < len(batch):
                    vid = batch[local_idx]["vacancy_id"]
                    await db.execute(
                        Vacancy.__table__.update()
                        .where(Vacancy.__table__.c.id == vid)
                        .values(direction=direction, updated_at=datetime.utcnow())
                    )
                    updated += 1
            await db.commit()
        await asyncio.sleep(0.5)
    logger.info("DSJ AI reclassify: updated %d vacancies", updated)


# ── Main entry point ────────────────────────────────────────


async def _backfill_embeddings() -> None:
    """Backfill embeddings for vacancies without one."""
    from app.services.embedding_service import backfill_vacancy_embeddings
    from app.database import async_session
    async with async_session() as session:
        count = await backfill_vacancy_embeddings(session)
        if count:
            logger.info("DSJ backfilled %d vacancy embeddings", count)


async def run_dsj_parser() -> None:
    if dsj_parser_status["status"] == "running":
        logger.warning("DSJ parser already running, skipping")
        return

    from app.config import settings
    if not settings.flaresolverr_url:
        logger.info("DSJ parser skipped: FLARESOLVERR_URL not configured")
        dsj_parser_status["status"] = "idle"
        return

    dsj_parser_status.update(
        status="running", vacancies_found=0, vacancies_saved=0, errors=0,
    )
    logger.info("Starting DSJ parser...")

    try:
        async with httpx.AsyncClient() as client:
            # Phase 1: collect paths
            job_hints = await _collect_job_paths(client)
            dsj_parser_status["vacancies_found"] = len(job_hints)
            logger.info("DSJ found %d unique job paths", len(job_hints))

            # Phase 2: filter already-fresh
            fresh_ids = await _get_fresh_dsj_ids()
            paths_to_fetch = [
                p for p in job_hints if _make_id(p) not in fresh_ids
            ]
            logger.info(
                "DSJ need details for %d vacancies (%d already fresh)",
                len(paths_to_fetch), len(fresh_ids),
            )

            if not paths_to_fetch:
                dsj_parser_status.update(status="completed", last_run=datetime.utcnow().isoformat())
                logger.info("DSJ parser: nothing new to fetch")
                return
            raw_items, expired_ids = await _fetch_details(
                client, paths_to_fetch, job_hints,
            )
            logger.info("DSJ parsed %d vacancy details", len(raw_items))

        # Phase 3a: delete expired from DB
        if expired_ids:
            deleted = await _delete_expired(expired_ids)
            logger.info("DSJ deleted %d expired vacancies", deleted)

        # Phase 3b: summarize EN → RU
        if raw_items:
            raw_items = await _translate_items(raw_items)
            logger.info("DSJ summarized %d vacancies", len(raw_items))

        # Phase 4: upsert + clear caches
        saved = await _save_and_clear_cache(raw_items)

        # Phase 5: AI reclassify uncertain DSJ vacancies
        try:
            await _ai_reclassify_dsj()
        except Exception as exc:
            logger.error("DSJ AI reclassify failed: %s", exc)

        try:
            await _backfill_embeddings()
        except Exception as exc:
            logger.error("DSJ embedding backfill failed: %s", exc)

        dsj_parser_status["status"] = "completed"
        dsj_parser_status["last_run"] = datetime.utcnow().isoformat()
        logger.info("DSJ parser completed: %d saved", saved)

    except Exception as exc:
        dsj_parser_status["status"] = "failed"
        dsj_parser_status["errors"] += 1
        logger.exception("DSJ parser failed: %s", exc)
