"""Stage 4 — export live platform data to the training parquet schema.

Run:  ``RECSYS_DATABASE_URL=postgresql://… python -m recsys.etl.export_from_db``

Reads the platform tables (users + construction profiles, vacancies,
vacancy_interaction, vacancy_outcome, favorites, recommendation_feedback) and
writes the same files the synthetic generator produces, so
``train_two_tower`` / ``train_gnn`` are identical for synthetic and real data.

The e5 ``embedding`` columns already maintained by the backend become ``text_vec``.
"""

from __future__ import annotations

import asyncio
import logging

import asyncpg
import pandas as pd

from recsys.config import settings
from recsys.data.schemas import ACTION_WEIGHT
from recsys.serde import to_storage

logger = logging.getLogger(__name__)
_ZERO_TEXT = [0.0] * settings.text_dim


def _parse_vec(value) -> list[float]:
    """pgvector arrives as a '[a,b,…]' string (or None) → list of floats."""
    if value is None:
        return list(_ZERO_TEXT)
    if isinstance(value, (list, tuple)):
        return [float(x) for x in value]
    return [float(x) for x in str(value).strip("[]").split(",") if x]


_YES = {"yes", "true", "True"}
# (output_field, db_column) for list-valued student fields whose names differ.
_STUDENT_LISTS = (
    ("target_roles", "target_roles"), ("normatives", "normative_docs"),
    ("doc_sections", "documentation_sections"), ("object_types", "object_types"),
    ("soft_skills", "soft_skills"), ("ai_tools", "ai_tools"),
    ("work_format", "work_format"),
)
_VACANCY_LISTS = (
    "required_tools", "required_normatives", "documentation_section",
    "object_types", "required_soft_skills", "work_format", "target_courses",
)
_VACANCY_INTS = (
    "salary_from", "salary_to", "duration_weeks", "hours_per_week",
    "published_days_ago",
)


def _weekly_load(value) -> int:
    digits = "".join(ch for ch in str(value or "") if ch.isdigit())
    return int(digits[:2]) if digits else 0


def _student_row(rec: dict) -> dict:
    out = {field: rec.get(col) or [] for field, col in _STUDENT_LISTS}
    out["student_id"] = str(rec["id"])
    out["tool_levels"] = rec.get("tool_levels") or {}
    out["course"] = rec.get("course") or 0
    out["pay_min"] = rec.get("pay_min") or 0
    out["travel_ready"] = str(rec.get("travel_ready")) in _YES
    out["own_laptop"] = str(rec.get("own_laptop")) in _YES
    out["weekly_load"] = _weekly_load(rec.get("weekly_load"))
    out["city"] = rec.get("location") or ""
    out["about_me"] = rec.get("about_me") or ""
    out["text_vec"] = _parse_vec(rec.get("embedding"))
    return to_storage(out)


def _vacancy_row(rec: dict) -> dict:
    out = {k: rec.get(k) or [] for k in _VACANCY_LISTS}
    out.update({k: rec.get(k) or 0 for k in _VACANCY_INTS})
    out["vacancy_id"] = str(rec["id"])
    out["company_id"] = str(rec.get("employer_id") or "unknown")
    out["direction"] = rec.get("direction") or ""
    out["city"] = rec.get("area") or ""
    out["title"] = rec.get("title") or ""
    out["text_vec"] = _parse_vec(rec.get("embedding"))
    return to_storage(out)


_STUDENT_SQL = """
SELECT u.id, u.location, u.course, u.embedding,
       p.target_roles, p.tool_levels, p.normative_docs, p.documentation_sections,
       p.object_types, p.soft_skills, p.ai_tools, p.work_format, p.pay_min,
       p.travel_ready, p.own_laptop, p.weekly_load, p.about_me
FROM users u
JOIN construction_student_profile p ON p.user_id = u.id
WHERE u.is_employer = false
"""

_VACANCY_SQL = """
SELECT id, employer_id, direction, required_tools, required_normatives,
       documentation_section, object_types, required_soft_skills, work_format,
       target_courses, salary_from, salary_to, duration_weeks, hours_per_week,
       area, title, embedding,
       GREATEST(0, EXTRACT(DAY FROM now() - published_at))::int AS published_days_ago
FROM vacancies
WHERE archived = false
"""

_INTERACTION_SQL = """
SELECT user_id AS student_id, vacancy_id, action,
       GREATEST(0, EXTRACT(DAY FROM now() - created_at))::int AS ts_days_ago
FROM vacancy_interactions
"""

_OUTCOME_SQL = """
SELECT user_id AS student_id, vacancy_id, event, actor,
       GREATEST(0, EXTRACT(DAY FROM now() - created_at))::int AS ts_days_ago
FROM vacancy_outcome
"""


async def _fetch(conn, sql: str) -> list[dict]:
    rows = await conn.fetch(sql)
    return [dict(r) for r in rows]


def _interaction_frame(rows: list[dict]) -> pd.DataFrame:
    for r in rows:
        r["weight"] = ACTION_WEIGHT.get(r["action"], 0.0)
        r["dwell_seconds"] = 0.0
    return pd.DataFrame(rows)


async def export() -> dict[str, int]:
    """Pull from Postgres and write the parquet dataset. Returns row counts."""
    if not settings.database_url:
        raise RuntimeError("RECSYS_DATABASE_URL is not set")
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    conn = await asyncpg.connect(settings.database_url)
    try:
        students = [_student_row(r) for r in await _fetch(conn, _STUDENT_SQL)]
        vacancies = [_vacancy_row(r) for r in await _fetch(conn, _VACANCY_SQL)]
        interactions = _interaction_frame(await _fetch(conn, _INTERACTION_SQL))
        outcomes = await _fetch(conn, _OUTCOME_SQL)
    finally:
        await conn.close()

    frames = {
        "students": pd.DataFrame(students),
        "vacancies": pd.DataFrame(vacancies),
        "interactions": interactions,
        "outcomes": pd.DataFrame(outcomes),
    }
    for name, df in frames.items():
        df.to_parquet(settings.data_dir / f"{name}.parquet", index=False)
    counts = {name: len(df) for name, df in frames.items()}
    logger.info("ETL export complete: %s", counts)
    return counts


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    print("exported:", asyncio.run(export()))


if __name__ == "__main__":
    main()
