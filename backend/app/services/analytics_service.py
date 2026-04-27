from collections import Counter, defaultdict
from datetime import datetime, timedelta

from sqlalchemy import func, select, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.vacancy import Vacancy
from app.services.stats_service import _build_direction_filter, _mid_salary_expr
from app.services.cache_service import cache_get, cache_set
from app.utils.sql import escape_like

CACHE_TTL = 300


def _build_filters(direction: str | None, experience: str | None, area: str | None) -> list:
    filters = [Vacancy.archived == False]
    direction_filter = _build_direction_filter(direction)
    if direction_filter is not None:
        filters.append(direction_filter)
    if experience:
        filters.append(Vacancy.experience == experience)
    if area:
        filters.append(Vacancy.area.ilike(f"%{escape_like(area)}%"))
    return filters


def _compute_skills_trend(rows: list, six_months_ago: datetime) -> dict:
    skill_total: Counter[str] = Counter()
    monthly_skills: defaultdict[str, Counter[str]] = defaultdict(Counter)
    for skills_list, month in rows:
        if not skills_list:
            continue
        month_key = month.strftime("%Y-%m")
        for s in skills_list:
            skill_total[s] += 1
            monthly_skills[month_key][s] += 1

    top5 = [name for name, _ in skill_total.most_common(5)]
    months_sorted = sorted(monthly_skills.keys())
    if months_sorted:
        start_month = six_months_ago.replace(day=1)
        all_months = [(start_month + timedelta(days=32 * i)).strftime("%Y-%m") for i in range(6)]
        months_sorted = sorted(set(all_months) | set(months_sorted))

    return {
        "months": months_sorted,
        "skills": [
            {"name": skill, "data": [monthly_skills.get(m, {}).get(skill, 0) for m in months_sorted]}
            for skill in top5
        ],
    }


async def _query_by_column(db: AsyncSession, column, filters: list, mid_salary, has_salary, limit: int = None) -> list:
    q = (select(column, func.count(), func.avg(mid_salary).filter(has_salary))
         .where(*filters).group_by(column).order_by(func.count().desc()))
    if limit:
        q = q.limit(limit)
    return (await db.execute(q)).fetchall()


async def _query_remote_stats(db: AsyncSession, filters: list) -> dict:
    remote_cond = or_(Vacancy.area.ilike("%удален%"), Vacancy.area.ilike("%remote%"), Vacancy.area.ilike("%дистанц%"))
    r_row = (await db.execute(
        select(func.count().filter(remote_cond), func.count().filter(~remote_cond)).where(*filters)
    )).one()
    return {"remote": r_row[0] or 0, "office": r_row[1] or 0}


async def get_analytics_overview(
    db: AsyncSession,
    direction: str | None = None,
    experience: str | None = None,
    area: str | None = None,
) -> dict:
    cache_key = f"analytics:{direction or 'all'}:{experience or 'all'}:{area or 'all'}"
    cached = await cache_get(cache_key)
    if cached:
        return cached

    filters = _build_filters(direction, experience, area)
    mid_salary = _mid_salary_expr()
    has_salary = (Vacancy.salary_from.isnot(None)) | (Vacancy.salary_to.isnot(None))

    exp_result = await db.execute(
        select(Vacancy.experience, func.count(), func.avg(mid_salary).filter(has_salary),
               func.min(mid_salary).filter(has_salary), func.max(mid_salary).filter(has_salary))
        .where(*filters).group_by(Vacancy.experience)
    )
    salary_by_experience = []
    experience_distribution = []
    for exp, cnt, avg_s, min_s, max_s in exp_result.fetchall():
        salary_by_experience.append({
            "experience": exp, "count": cnt, "avgSalary": int(avg_s or 0),
            "minSalary": int(min_s or 0), "maxSalary": int(max_s or 0),
        })
        experience_distribution.append({"experience": exp, "count": cnt})

    area_rows = await _query_by_column(db, Vacancy.area, filters, mid_salary, has_salary, 10)
    comp_rows = await _query_by_column(db, Vacancy.company, filters, mid_salary, has_salary, 15)
    dir_rows = await _query_by_column(db, Vacancy.direction, filters, mid_salary, has_salary)

    now = datetime.utcnow()
    six_months_ago = now - timedelta(days=180)
    skills_result = await db.execute(
        select(Vacancy.key_skills, func.date_trunc("month", Vacancy.published_at).label("month"))
        .where(*filters, Vacancy.published_at >= six_months_ago)
    )

    result = {
        "salaryByExperience": salary_by_experience,
        "experienceDistribution": experience_distribution,
        "salaryByArea": [{"area": a, "count": c, "avgSalary": int(s or 0)} for a, c, s in area_rows],
        "topCompanies": [{"company": c, "count": n, "avgSalary": int(s or 0)} for c, n, s in comp_rows],
        "salaryByDirection": [{"direction": d, "count": c, "avgSalary": int(s or 0)} for d, c, s in dir_rows],
        "remoteStats": await _query_remote_stats(db, filters),
        "skillsTrend": _compute_skills_trend(skills_result.fetchall(), six_months_ago),
    }
    await cache_set(cache_key, result, CACHE_TTL)
    return result
