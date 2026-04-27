from collections import Counter
from datetime import datetime, timedelta

from sqlalchemy import func, select, case, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.vacancy import Vacancy
from app.services.cache_service import cache_get, cache_set
from app.utils.sql import escape_like


DIRECTION_MAP = {
    "data_science": "Data Scientist",
    "ml_engineering": "ML Engineer",
    "data_analytics": "Data Analyst",
    "data_engineering": "Data Engineer",
    "nlp_llm": "NLP Engineer",
    "computer_vision": "CV Engineer",
    "mlops": "MLOps Engineer",
}

CACHE_TTL = 300


def _build_direction_filter(direction: str | None):
    if direction and direction in DIRECTION_MAP:
        return Vacancy.direction.ilike(f"%{escape_like(DIRECTION_MAP[direction])}%")
    if direction and direction != "exploring":
        return Vacancy.direction.ilike(f"%{escape_like(direction)}%")
    return None


def _mid_salary_expr():
    return case(
        (
            and_(Vacancy.salary_from.isnot(None), Vacancy.salary_to.isnot(None)),
            (Vacancy.salary_from + Vacancy.salary_to) / 2,
        ),
        (Vacancy.salary_from.isnot(None), Vacancy.salary_from),
        (Vacancy.salary_to.isnot(None), Vacancy.salary_to),
    )


def _compute_skill_salaries(skill: str, sal_rows: list) -> int:
    skill_lower = skill.lower()
    salaries = []
    for skills_list, sal_from, sal_to in sal_rows:
        if not skills_list or not any(s.lower() == skill_lower for s in skills_list):
            continue
        if sal_from and sal_to:
            salaries.append((sal_from + sal_to) / 2)
        elif sal_from:
            salaries.append(sal_from)
        elif sal_to:
            salaries.append(sal_to)
    return int(sum(salaries) / len(salaries)) if salaries else 0


def _build_top_skills(skill_counts: Counter, sal_rows: list) -> list[dict]:
    result = []
    for skill, count in skill_counts.most_common(10):
        avg_sal = _compute_skill_salaries(skill, sal_rows)
        salaries_count = sum(
            1 for skills_list, sf, st in sal_rows
            if skills_list and (sf or st) and any(s.lower() == skill.lower() for s in skills_list)
        )
        result.append({"name": skill, "count": count, "avgSalary": avg_sal, "vacanciesWithSalary": salaries_count})
    return result


_SALARY_BUCKETS = [
    ("100-150k", 100000, 150000), ("150-250k", 150000, 250000),
    ("250-400k", 250000, 400000), ("400-600k", 400000, 600000), ("600k+", 600000, 999999999),
]


async def _query_salary_distribution(db: AsyncSession, pf: list, mid_salary, has_salary) -> list[dict]:
    bucket_cols = [func.count().filter(and_(mid_salary >= lo, mid_salary < hi)) for _, lo, hi in _SALARY_BUCKETS]
    row = (await db.execute(select(*bucket_cols).where(*pf, has_salary))).one()
    return [{"range": label, "count": row[i] or 0} for i, (label, _, _) in enumerate(_SALARY_BUCKETS)]


async def _query_daily_trend(db: AsyncSession, pf: list, now: datetime) -> list[dict]:
    thirty_days_ago = now - timedelta(days=30)
    day_num = func.floor(func.extract("epoch", now - Vacancy.published_at) / 86400)
    trend_result = await db.execute(
        select(day_num.label("dn"), func.count()).where(*pf, Vacancy.published_at >= thirty_days_ago).group_by("dn")
    )
    trend_map = {int(r[0]): r[1] for r in trend_result.fetchall()}
    return [{"date": (now - timedelta(days=i)).strftime("%d.%m"), "count": trend_map.get(i, 0)} for i in range(29, -1, -1)]


async def get_dashboard_stats(db: AsyncSession, direction: str | None = None) -> dict:
    cache_key = f"stats:{direction or 'all'}"
    cached = await cache_get(cache_key)
    if cached:
        return cached

    active = Vacancy.archived == False
    direction_filter = _build_direction_filter(direction)
    pf = [active, direction_filter] if direction_filter is not None else [active]

    now = datetime.utcnow()
    week_ago = now - timedelta(days=7)
    mid_salary = _mid_salary_expr()
    has_salary = (Vacancy.salary_from.isnot(None)) | (Vacancy.salary_to.isnot(None))

    row = (await db.execute(
        select(func.count(), func.count().filter(Vacancy.published_at >= week_ago), func.avg(mid_salary).filter(has_salary))
        .where(*pf)
    )).one()
    total, new_this_week, avg_salary = row[0] or 0, row[1] or 0, int(row[2] or 0)

    all_rows = (await db.execute(select(Vacancy.key_skills, Vacancy.salary_from, Vacancy.salary_to).where(*pf))).fetchall()
    skill_counts: Counter[str] = Counter()
    for skills_list, _, _ in all_rows:
        if skills_list:
            skill_counts.update(skills_list)

    sal_rows = [(sk, sf, st) for sk, sf, st in all_rows if sf or st]

    dir_result = await db.execute(
        select(Vacancy.direction, func.count()).where(*pf).group_by(Vacancy.direction).order_by(func.count().desc())
    )

    result = {
        "totalVacancies": total,
        "avgSalary": avg_salary,
        "mostDemandedSkill": skill_counts.most_common(1)[0][0] if skill_counts else "Python",
        "newThisWeek": new_this_week,
        "directionDistribution": [{"name": r[0], "value": r[1]} for r in dir_result.fetchall()],
        "topSkills": _build_top_skills(skill_counts, sal_rows),
        "salaryDistribution": await _query_salary_distribution(db, pf, mid_salary, has_salary),
        "dailyTrend": await _query_daily_trend(db, pf, now),
    }
    await cache_set(cache_key, result, CACHE_TTL)
    return result
