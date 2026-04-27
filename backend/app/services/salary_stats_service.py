from collections import Counter
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.vacancy import Vacancy
from app.services.cache_service import cache_get, cache_set
from app.services.stats_service import _mid_salary_expr, _build_top_skills
from app.utils.sql import escape_like

CACHE_TTL = 300

DIRECTION_SLUG_MAP = {
    "data-scientist": "Data Scientist",
    "ml-engineer": "ML Engineer",
    "data-analyst": "Data Analyst",
    "data-engineer": "Data Engineer",
    "mlops": "MLOps",
    "nlp-engineer": "NLP",
    "computer-vision": "Computer Vision",
    "bi-analyst": "BI Analyst",
}

CITY_SLUG_MAP = {
    "moskva": "Москва",
    "sankt-peterburg": "Санкт-Петербург",
    "novosibirsk": "Новосибирск",
    "kazan": "Казань",
    "ekaterinburg": "Екатеринбург",
    "udalenno": None,
}

EXPERIENCE_LABELS = {
    "noExperience": "Без опыта",
    "between1And3": "1–3 года",
    "between3And6": "3–6 лет",
    "moreThan6": "6+ лет",
}


def _build_filters(direction_slug: str, city_slug: str) -> list:
    filters: list = [Vacancy.archived == False]  # noqa: E712

    direction = DIRECTION_SLUG_MAP.get(direction_slug)
    if direction:
        filters.append(Vacancy.direction.ilike(f"%{escape_like(direction)}%"))

    city = CITY_SLUG_MAP.get(city_slug)
    if city is not None:
        filters.append(Vacancy.area.ilike(f"%{escape_like(city)}%"))

    return filters


def _percentile_salary(salaries: list[float], pct: float) -> int:
    if not salaries:
        return 0
    idx = min(int(len(salaries) * pct), len(salaries) - 1)
    return int(sorted(salaries)[idx])


def _extract_raw_salaries(all_rows: list) -> list[float]:
    raw: list[float] = []
    for _, sf, st in all_rows:
        if sf and st:
            raw.append((sf + st) / 2)
        elif sf:
            raw.append(float(sf))
        elif st:
            raw.append(float(st))
    return raw


def _extract_skill_counts(all_rows: list) -> Counter:
    counts: Counter = Counter()
    for skills_list, _, _ in all_rows:
        if skills_list:
            counts.update(skills_list)
    return counts


def _build_result(
    direction_slug: str,
    city_slug: str,
    total: int,
    new_this_week: int,
    avg_salary: int,
    raw_salaries: list[float],
    top_skills: list,
    salary_by_exp: list,
) -> dict:
    return {
        "totalVacancies": total,
        "newThisWeek": new_this_week,
        "avgSalary": avg_salary,
        "medianSalary": _percentile_salary(raw_salaries, 0.5),
        "p25Salary": _percentile_salary(raw_salaries, 0.25),
        "p75Salary": _percentile_salary(raw_salaries, 0.75),
        "topSkills": top_skills[:10],
        "salaryByExperience": salary_by_exp,
        "directionSlug": direction_slug,
        "citySlug": city_slug,
        "directionName": DIRECTION_SLUG_MAP[direction_slug],
        "cityName": CITY_SLUG_MAP[city_slug] or "Удалённо",
    }


async def _query_salary_by_experience(
    db: AsyncSession,
    filters: list,
) -> list[dict]:
    mid_salary = _mid_salary_expr()
    rows = await db.execute(
        select(
            Vacancy.experience,
            func.count(),
            func.avg(mid_salary).filter(
                (Vacancy.salary_from.isnot(None)) | (Vacancy.salary_to.isnot(None))
            ),
        )
        .where(*filters)
        .group_by(Vacancy.experience)
    )
    result = []
    for exp_key, count, avg_sal in rows.fetchall():
        if exp_key and exp_key in EXPERIENCE_LABELS:
            result.append({
                "key": exp_key,
                "label": EXPERIENCE_LABELS[exp_key],
                "count": count,
                "avgSalary": int(avg_sal or 0),
            })
    return sorted(result, key=lambda x: list(EXPERIENCE_LABELS).index(x["key"]))


async def get_salary_stats(
    db: AsyncSession,
    direction_slug: str,
    city_slug: str,
) -> dict | None:
    if direction_slug not in DIRECTION_SLUG_MAP:
        return None
    if city_slug not in CITY_SLUG_MAP:
        return None

    cache_key = f"salary:{direction_slug}:{city_slug}"
    cached = await cache_get(cache_key)
    if cached:
        return cached

    filters = _build_filters(direction_slug, city_slug)
    mid_salary = _mid_salary_expr()
    has_salary = (Vacancy.salary_from.isnot(None)) | (Vacancy.salary_to.isnot(None))
    week_ago = datetime.utcnow() - timedelta(days=7)

    base_row = (await db.execute(
        select(
            func.count(),
            func.count().filter(Vacancy.published_at >= week_ago),
            func.avg(mid_salary).filter(has_salary),
        ).where(*filters)
    )).one()

    total = base_row[0] or 0
    new_this_week = base_row[1] or 0
    avg_salary = int(base_row[2] or 0)

    all_rows = (await db.execute(
        select(Vacancy.key_skills, Vacancy.salary_from, Vacancy.salary_to).where(*filters)
    )).fetchall()

    raw_salaries = _extract_raw_salaries(all_rows)
    skill_counts = _extract_skill_counts(all_rows)
    sal_rows = [(sk, sf, st) for sk, sf, st in all_rows if sf or st]
    top_skills = _build_top_skills(skill_counts, sal_rows)
    salary_by_exp = await _query_salary_by_experience(db, filters)

    result = _build_result(
        direction_slug, city_slug, total, new_this_week, avg_salary,
        raw_salaries, top_skills, salary_by_exp,
    )
    await cache_set(cache_key, result, CACHE_TTL)
    return result
