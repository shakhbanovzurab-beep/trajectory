import asyncio
import logging
import re
from collections import defaultdict
from datetime import datetime, timedelta

import httpx
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.database import async_session
from app.models.vacancy import Vacancy
from app.models.skill import SkillRelationship
from app.parser.hh_client import hh_client
from app.services.direction_classifier import classify_direction, _heuristic_classify, _classify_batch_deepseek
from app.services.cache_service import cache_delete_pattern
from app.utils.currency import to_rub

logger = logging.getLogger(__name__)

# Узкие роли по дисциплинам учебного плана ПГС (студент 2-4 курса).
# Все запросы — только experience=noExperience (без опыта), area=76 (Ростов-на-Дону),
# search_field=name (только название вакансии, чтобы не ловить шум из описаний).
HH_AREA_ROSTOV: int = 76

# (direction_hint, search_text, employment)
# experience всегда 'noExperience' — отсекает Ведущих/Главных/Руководителей групп.
SEARCH_QUERIES: list[tuple[str, str, str | None]] = [
    # ─── Проектирование (АС/КЖ/КМ/АР/ОВ/ВК/ЭО — основные разделы ПГС) ───
    ("Проектировщик ПГС", "проектировщик строительство", None),
    ("Проектировщик ПГС", "инженер-проектировщик ПГС", None),
    ("Проектировщик КЖ/КМ", "проектировщик КЖ", None),
    ("Проектировщик КЖ/КМ", "проектировщик КМ", None),
    ("Проектировщик ОВ/ВК", "проектировщик ОВ", None),
    ("Проектировщик ОВ/ВК", "проектировщик ВК", None),
    ("Конструктор зданий", "инженер-конструктор зданий", None),
    ("Конструктор зданий", "конструктор строительство", None),
    # ─── BIM / Revit / ArchiCAD ───
    ("BIM-моделлер", "BIM моделлер", None),
    ("BIM-моделлер", "BIM специалист", None),
    ("BIM-моделлер", "Revit", None),
    # ─── Архитектура ───
    ("Помощник архитектора", "помощник архитектора", None),
    ("Архитектор-стажёр", "стажер архитектор", None),
    # ─── Сметное дело ───
    ("Помощник сметчика", "помощник сметчика", None),
    ("Сметчик ПГС", "инженер-сметчик", None),
    # ─── ПТО (производственно-технический отдел) ───
    ("Помощник инженера ПТО", "помощник инженера ПТО", None),
    ("Инженер ПТО (без опыта)", "инженер ПТО", None),
    # ─── Геодезия ───
    ("Помощник геодезиста", "помощник геодезиста", None),
    ("Геодезист-стажёр", "геодезист", None),
    # ─── Стройплощадка / прорабство (студенту разрешено как помощник) ───
    ("Помощник прораба", "помощник прораба", None),
    ("Помощник мастера СМР", "помощник мастера строительство", None),
    # ─── Лаборатория стройматериалов ───
    ("Лаборант стройматериалов", "лаборант стройматериалов", None),
    ("Лаборант стройматериалов", "лаборант бетон", None),
    ("Лаборант грунтов", "лаборант грунтов", None),
]

# Стоп-слова в title: вакансии с этими словами отбрасываются как нерелевантные.
TITLE_STOPWORDS: tuple[str, ...] = (
    "продаж", "продав", "риелтор", "риэлтор", "недвижимост",
    "бухгалтер", "1с", "юрист", "маркетолог", "smm",
    "backend", "frontend", "fullstack", "ит ", "it ",
    "разработчик", "программист", "аналитик данных", "data ",
    "колл-центр", "оператор колл", "оператор связи",
    "менеджер по работе с клиент", "клиентский менеджер",
    "агент по ", "торговый представитель",
    "электромонтаж", "монтажник кондиционер", "монтажник вент",
    "разнорабочий", "грузчик", "уборщ", "охранник",
    "бетонщик", "арматурщик", "каменщик", "штукатур", "маляр", "кровельщик",
    # Шум который HH OR-ом затягивает по «помощник», «инженер», «лаборант»:
    "повар", "официант", "бариста", "склад", "магазин", "кафе",
    "медицин", "фельдшер", "стоматолог", "ветерин", "клиник",
    "автосбор", "шиномонтаж", "посудомой", "печатник", "медиабай",
    "qa ", "тестировщик", "qa engineer",
    "трансмиссия", "электронщик", "связи", "технолог",
    "крюинг", "логист", "воспитатель",
    "мастер чистоты", "мастер сочного", "мастер-эксперт",
    "ассистент инженера", "техник кдл", "лабораторный техник",
    # Не-ПГС инженерные домены (авиа/АСУТП/КИПиА/электроника/электрика/ИБ):
    "летательн", "авиа", "самолет", "беспилотн", "вертолет",
    "асутп", "кипиа", "кип ", "слаботочн",
    "кибербез", "информационной безопас", "информбез",
    "электрик", "энергетик", "электроснаб", "электромонт",
    "телеком", "связ", "сетевой", "rf-инженер", "радио",
    "химик", "эколог", "технолог производства",
    # Уровень: senior-роли всё-таки иногда обходят experience=noExperience HH:
    "ведущ", "главн", "начальник", "руководит", "директор",
    "senior", "lead ", "team lead",
)

# Positive whitelist: title MUST match this regex to be kept.
# Иначе HH OR-токенизация затаскивает «помощник в магазин» по слову «помощник».
_TITLE_RELEVANT_RE = re.compile(
    r"проектировщик"
    r"|инженер[-\s]?конструктор"
    r"|инженер[-\s]?проектировщик"
    r"|конструктор\s*(?:зда|стр|жил|гражд|пгс|кж|км|пром|металл|железобет)"
    r"|сметч"
    r"|\bпрораб"
    r"|архитектор"
    r"|bim[-\s]?(?:модел|инженер|специал|координ|менедж)"
    r"|\brevit\b|\barchicad\b|\bautocad\b"
    r"|инженер\s*пто|\bпто\b"
    r"|геодез"
    r"|лаборант\s*(?:стр|бет|материал|грунт|стройла|строит)"
    r"|мастер\s+(?:смр|строит)"
    r"|помощник\s+(?:проектировщик|конструктор|сметчик|прораб|архитектор|геодез|инженер\s+пто)"
    r"|стаж[её]р[-\s]+(?:проектировщик|конструктор|архитектор|геодез|сметчик)"
    r"|инженер[-\s]сметчик"
    r"|техник[-\s]строит",
    re.IGNORECASE,
)

# Parser state
parser_status = {
    "status": "idle",
    "last_run": None,
    "vacancies_found": 0,
    "vacancies_saved": 0,
    "errors": 0,
}


def _title_is_relevant(title: str) -> bool:
    """Whitelist + blacklist:
    title MUST match a PGS role regex AND NOT contain stop-words.
    HH OR-токенизирует text-запрос по словам, поэтому без жёсткого whitelist
    в выборку лезут «помощник в магазин», «помощник повара», «инженер-технолог».
    """
    low = title.lower()
    if any(stop in low for stop in TITLE_STOPWORDS):
        return False
    return bool(_TITLE_RELEVANT_RE.search(title))


async def _collect_vacancy_ids(client: httpx.AsyncClient) -> dict[str, str]:
    """Phase 1: Search HH and collect unique vacancy IDs with direction hints."""
    vacancy_hints: dict[str, str] = {}
    skipped_stop = 0
    skipped_area = 0
    for hint, query, employment in SEARCH_QUERIES:
        logger.info("Searching: %s [emp=%s]", query, employment)
        page = 0
        while page < 20:
            result = await hh_client.search_vacancies(
                client,
                query,
                page=page,
                area=HH_AREA_ROSTOV,
                employment=employment,
                experience="noExperience",
            )
            if not result or not result.get("items"):
                break
            for item in result["items"]:
                vid = str(item["id"])
                title = item.get("name", "")
                if not _title_is_relevant(title):
                    skipped_stop += 1
                    continue
                # HH area=76 ищет по региону компании; вакансия может оказаться
                # в Усть-Луге (Ленобласть). Жёстко фильтруем по точному area.id.
                area_id = str((item.get("area") or {}).get("id", ""))
                if area_id and area_id != str(HH_AREA_ROSTOV):
                    skipped_area += 1
                    continue
                if vid not in vacancy_hints:
                    vacancy_hints[vid] = hint
            pages = result.get("pages", 0)
            page += 1
            if page >= pages:
                break
            await asyncio.sleep(0.1)
    logger.info(
        "Filter: %d unique kept, %d skipped by stop-words, %d skipped by area",
        len(vacancy_hints), skipped_stop, skipped_area,
    )
    return vacancy_hints


async def _get_fresh_ids() -> set[str]:
    """Phase 2: Get IDs already fresh in DB."""
    async with async_session() as session:
        cutoff = datetime.utcnow() - timedelta(hours=12)
        result = await session.execute(select(Vacancy.id).where(Vacancy.updated_at >= cutoff))
        return {row[0] for row in result.fetchall()}


async def _fetch_and_upsert(client: httpx.AsyncClient, ids_to_fetch: list[str], vacancy_hints: dict[str, str]) -> int:
    """Phase 3: Fetch vacancy details and upsert in batches."""
    saved = 0
    batch: list[dict] = []
    for i, vid in enumerate(ids_to_fetch):
        detail = await hh_client.get_vacancy_detail(client, vid)
        if not detail:
            parser_status["errors"] += 1
            continue
        vacancy_data = _parse_vacancy(detail, vacancy_hints.get(vid))
        if vacancy_data:
            batch.append(vacancy_data)
        if len(batch) >= 50 or i == len(ids_to_fetch) - 1:
            if batch:
                try:
                    saved += await _upsert_batch(batch)
                    parser_status["vacancies_saved"] = saved
                except Exception as e:
                    logger.error("Batch upsert failed: %s", e)
                    parser_status["errors"] += 1
                batch = []
        if (i + 1) % 100 == 0:
            logger.info("Progress: %d/%d details fetched, %d saved", i + 1, len(ids_to_fetch), saved)
    return saved


async def _ai_reclassify_uncertain():
    """Phase 4: Re-classify low-confidence vacancies via DeepSeek AI."""
    async with async_session() as session:
        result = await session.execute(
            select(Vacancy.id, Vacancy.title, Vacancy.key_skills, Vacancy.description)
            .where(Vacancy.archived == False)
        )
        rows = result.fetchall()

    uncertain: list[dict] = []
    for vacancy_id, title, skills, desc in rows:
        _dir, _score, confident = _heuristic_classify(
            title, desc or "", skills or [], None,
        )
        if not confident:
            uncertain.append({
                "vacancy_id": vacancy_id,
                "idx": len(uncertain),
                "title": title,
                "skills": skills or [],
                "desc": desc or "",
            })

    if not uncertain:
        logger.info("AI reclassify: all vacancies are confident, nothing to do")
        return

    logger.info("AI reclassify: %d uncertain vacancies, sending to DeepSeek", len(uncertain))
    updated = 0

    # Process in batches of 20
    for batch_start in range(0, len(uncertain), 20):
        batch = uncertain[batch_start:batch_start + 20]
        items = [{"idx": i, "title": v["title"], "skills": v["skills"], "desc": v["desc"]} for i, v in enumerate(batch)]
        ai_results = await _classify_batch_deepseek(items)

        if not ai_results:
            continue

        async with async_session() as session:
            for local_idx, direction in ai_results.items():
                if 0 <= local_idx < len(batch):
                    vid = batch[local_idx]["vacancy_id"]
                    await session.execute(
                        Vacancy.__table__.update()
                        .where(Vacancy.id == vid)
                        .values(direction=direction, updated_at=datetime.utcnow())
                    )
                    updated += 1
            await session.commit()

        await asyncio.sleep(0.5)  # rate limit

    logger.info("AI reclassify: updated %d / %d uncertain vacancies", updated, len(uncertain))


async def _backfill_embeddings():
    """Phase 4b: Generate embeddings for new vacancies."""
    from app.services.embedding_service import backfill_vacancy_embeddings
    async with async_session() as session:
        count = await backfill_vacancy_embeddings(session)
        if count:
            logger.info("Backfilled %d vacancy embeddings", count)


async def _post_parse_cleanup():
    """Phase 5+6: Cleanup and rebuild.

    AI reclassify is skipped: DeepSeek prompt is tuned for DS taxonomy and
    would misclassify construction roles. Direction comes from search hint.
    """
    try:
        await _backfill_embeddings()
    except Exception as e:
        logger.error("Embedding backfill failed: %s", e)
    try:
        await _cleanup_archived()
    except Exception as e:
        logger.error("Cleanup failed: %s", e)
    try:
        await _rebuild_skill_relationships()
    except Exception as e:
        logger.error("Skill rebuild failed: %s", e)
    for pattern in ["stats:*", "analytics:*", "skill_graph*", "vacancy:*", "chat:*"]:
        await cache_delete_pattern(pattern)


async def run_parser() -> None:
    if parser_status["status"] == "running":
        logger.warning("Parser is already running, skipping")
        return

    parser_status["status"] = "running"
    parser_status["vacancies_found"] = 0
    parser_status["vacancies_saved"] = 0
    parser_status["errors"] = 0
    logger.info("Starting vacancy parser...")

    try:
        async with httpx.AsyncClient() as client:
            vacancy_hints = await _collect_vacancy_ids(client)
            parser_status["vacancies_found"] = len(vacancy_hints)
            logger.info("Found %d unique vacancy IDs", len(vacancy_hints))

            fresh_ids = await _get_fresh_ids()
            ids_to_fetch = [vid for vid in vacancy_hints if vid not in fresh_ids]
            logger.info("Need to fetch details for %d vacancies (%d already fresh)", len(ids_to_fetch), len(fresh_ids))

            saved = await _fetch_and_upsert(client, ids_to_fetch, vacancy_hints)
            parser_status["vacancies_saved"] = saved
            logger.info("Saved %d vacancies", saved)

        await _post_parse_cleanup()
        parser_status["status"] = "completed"
        parser_status["last_run"] = datetime.utcnow().isoformat()
        logger.info("Parser completed successfully")

    except Exception as e:
        parser_status["status"] = "failed"
        parser_status["errors"] += 1
        logger.exception("Parser failed: %s", e)


def _parse_vacancy(detail: dict, hint: str | None) -> dict | None:
    try:
        salary = detail.get("salary") or {}
        currency = salary.get("currency")
        gross = salary.get("gross", False)

        key_skills = [s["name"] for s in detail.get("key_skills", [])]
        title = detail.get("name", "")
        description = detail.get("description", "")

        direction = classify_direction(title, description, key_skills, hint)

        published = detail.get("published_at", "")
        if published:
            published_dt = datetime.fromisoformat(published)
            if published_dt.tzinfo is not None:
                published_dt = published_dt.replace(tzinfo=None)
        else:
            published_dt = datetime.utcnow()

        employer = detail.get("employer") or {}
        logo_urls = employer.get("logo_urls") or {}

        return {
            "id": str(detail["id"]),
            "title": title,
            "company": employer.get("name", "Unknown"),
            "employer_id": str(employer["id"]) if employer.get("id") else None,
            "employer_url": employer.get("alternate_url"),
            "employer_logo": logo_urls.get("240") or logo_urls.get("90") or logo_urls.get("original"),
            "salary_from": to_rub(salary.get("from"), currency, gross),
            "salary_to": to_rub(salary.get("to"), currency, gross),
            "salary_currency": currency,
            "salary_gross": gross,
            "experience": (detail.get("experience") or {}).get("id", "noExperience"),
            "key_skills": key_skills,
            "description": description,
            "area": (detail.get("area") or {}).get("name", ""),
            "published_at": published_dt,
            "url": detail.get("alternate_url", ""),
            "direction": direction,
            "title_en": None,
            "description_en": None,
            "archived": detail.get("archived", False),
            "created_at": datetime.utcnow(),
            "updated_at": datetime.utcnow(),
        }
    except Exception as e:
        logger.error("Failed to parse vacancy %s: %s", detail.get("id"), e)
        return None


async def _upsert_batch(batch: list[dict]) -> int:
    async with async_session() as session:
        stmt = pg_insert(Vacancy).values(batch)
        stmt = stmt.on_conflict_do_update(
            index_elements=["id"],
            set_={
                "title": stmt.excluded.title,
                "company": stmt.excluded.company,
                "employer_id": stmt.excluded.employer_id,
                "employer_url": stmt.excluded.employer_url,
                "employer_logo": stmt.excluded.employer_logo,
                "salary_from": stmt.excluded.salary_from,
                "salary_to": stmt.excluded.salary_to,
                "salary_currency": stmt.excluded.salary_currency,
                "salary_gross": stmt.excluded.salary_gross,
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
            },
        )
        await session.execute(stmt)
        await session.commit()
    return len(batch)


_CLEANUP_CUTOFF_DAYS = 30


async def _cleanup_archived() -> None:
    async with async_session() as session:
        cutoff = datetime.utcnow() - timedelta(days=_CLEANUP_CUTOFF_DAYS)
        result = await session.execute(
            delete(Vacancy).where((Vacancy.archived == True) | (Vacancy.published_at < cutoff))
        )
        await session.commit()
        logger.info("Cleaned up %d archived/old vacancies", result.rowcount)


async def run_cleanup_archived() -> None:
    """Public entrypoint for the scheduler — runs even if the parser crashed."""
    try:
        await _cleanup_archived()
    except Exception as exc:
        logger.error("Scheduled cleanup_archived failed: %s", exc)


async def _rebuild_skill_relationships() -> None:
    logger.info("Rebuilding skill co-occurrence...")
    async with async_session() as session:
        await session.execute(delete(SkillRelationship))

        result = await session.execute(select(Vacancy.key_skills).where(Vacancy.archived == False))
        rows = result.fetchall()

        co_occurrence: dict[tuple[str, str], int] = defaultdict(int)
        for (skills,) in rows:
            if not skills:
                continue
            normalized = sorted(set(s.strip() for s in skills if s.strip()))
            for i in range(len(normalized)):
                for j in range(i + 1, len(normalized)):
                    pair = tuple(sorted([normalized[i], normalized[j]]))
                    co_occurrence[pair] += 1

        if co_occurrence:
            batch = [
                {"skill_a": a, "skill_b": b, "co_occurrence_count": count}
                for (a, b), count in co_occurrence.items()
                if count >= 2
            ]
            if batch:
                await session.execute(pg_insert(SkillRelationship).values(batch))

        await session.commit()
        logger.info("Rebuilt %d skill relationships", len(co_occurrence))
