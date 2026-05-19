from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, func, or_, and_, cast, String, case
from sqlalchemy.ext.asyncio import AsyncSession
from typing import Optional

from app.database import get_db
from app.models.vacancy import Vacancy
from app.models.company_profile import CompanyProfile
from app.models.interview_invitation import InterviewInvitation
from app.utils.sql import escape_like
from fastapi import HTTPException
from app.schemas.vacancy import VacancySchema, VacancyDetailSchema, VacancyListResponse
from app.services.stats_service import DIRECTION_MAP
from app.services.cache_service import cache_get, cache_set
from app.services.auth_service import get_current_user, get_optional_user
from app.models.user import User
from app.utils.currency import get_rates

router = APIRouter()

_EXP_ORDER = case(
    (Vacancy.experience == "noExperience", 0),
    (Vacancy.experience == "between1And3", 1),
    (Vacancy.experience == "between3And6", 2),
    (Vacancy.experience == "moreThan6", 3),
    else_=4,
)

def _currency_rate_expr():
    """Build SQL CASE with live CBR exchange rates."""
    rates = get_rates()
    return case(
        *[
            (Vacancy.salary_currency == code, rate)
            for code, rate in rates.items()
            if code not in ("RUR", "RUB")
        ],
        else_=1,
    )


def _period_divisor():
    """Yearly salaries → monthly for fair comparison."""
    return case(
        (Vacancy.salary_period == "year", 12),
        else_=1,
    )


def _salary_from_rub():
    return (Vacancy.salary_from * _currency_rate_expr() / _period_divisor()).label("salary_from_rub")


def _salary_to_rub():
    return (Vacancy.salary_to * _currency_rate_expr() / _period_divisor()).label("salary_to_rub")


def _build_vacancy_filters(
    search: str, direction: str | None, experience: str | None,
    area: str | None, salary_from: int | None, salary_to: int | None,
    skill: str | None, has_salary: bool | None, source: str | None = None,
) -> list:
    filters = [
        Vacancy.moderation_status == "approved",
        or_(Vacancy.expires_at.is_(None), Vacancy.expires_at > func.now()),
    ]
    if source:
        filters.append(Vacancy.source == source)
    if search:
        pattern = f"%{escape_like(search)}%"
        filters.append(or_(
            Vacancy.title.ilike(pattern),
            Vacancy.company.ilike(pattern),
            cast(Vacancy.key_skills, String).ilike(pattern),
        ))
    if direction:
        db_direction = DIRECTION_MAP.get(direction, direction)
        filters.append(Vacancy.direction.ilike(f"%{escape_like(db_direction)}%"))
    if experience:
        filters.append(Vacancy.experience == experience)
    if area:
        filters.append(Vacancy.area.ilike(f"%{escape_like(area)}%"))
    if salary_from is not None:
        rate = _currency_rate_expr()
        filters.append(or_(
            Vacancy.salary_from * rate >= salary_from,
            Vacancy.salary_to * rate >= salary_from,
        ))
    if salary_to is not None:
        rate = _currency_rate_expr()
        filters.append(or_(
            Vacancy.salary_to * rate <= salary_to,
            Vacancy.salary_from * rate <= salary_to,
        ))
    if has_salary:
        filters.append(or_(Vacancy.salary_from.isnot(None), Vacancy.salary_to.isnot(None)))
    if skill:
        filters.append(cast(Vacancy.key_skills, String).ilike(f"%{escape_like(skill)}%"))
    return filters


def _vacancy_sort_order(sort_by: str):
    sort_map = {
        "salary_desc": _salary_to_rub().desc().nullslast(),
        "salary_asc": _salary_from_rub().asc().nullslast(),
        "experience_asc": _EXP_ORDER.asc(),
        "experience_desc": _EXP_ORDER.desc(),
        "date_asc": Vacancy.published_at.asc(),
    }
    return sort_map.get(sort_by, Vacancy.published_at.desc())


def _vacancy_to_schema(v: Vacancy) -> VacancySchema:
    return VacancySchema(
        id=v.id, title=v.title, company=v.company,
        employer_id=v.employer_id, employer_url=v.employer_url,
        employer_logo=v.employer_logo, salary_from=v.salary_from,
        salary_to=v.salary_to, salary_currency=v.salary_currency,
        salary_period=v.salary_period, experience=v.experience,
        key_skills=v.key_skills or [], area=v.area,
        published_at=v.published_at.isoformat(), url=v.url,
        direction=v.direction, source=v.source or "hh",
    )


def _vacancy_filter_params(
    search: str = Query(default="", description="Search query"),
    direction: Optional[str] = Query(default=None),
    experience: Optional[str] = Query(default=None),
    area: Optional[str] = Query(default=None),
    salary_from: Optional[int] = Query(default=None),
    salary_to: Optional[int] = Query(default=None),
    skill: Optional[str] = Query(default=None),
    has_salary: Optional[bool] = Query(default=None),
    source: Optional[str] = Query(default=None),
) -> dict:
    return locals()


def _vacancies_cache_key(
    page: int, limit: int, sort_by: str, fp: dict, is_pro: bool,
) -> str:
    parts = [
        f"p{page}", f"l{limit}", sort_by,
        fp.get("search") or "", fp.get("direction") or "",
        fp.get("experience") or "", fp.get("area") or "",
        str(fp.get("salary_from") or ""), str(fp.get("salary_to") or ""),
        fp.get("skill") or "", str(fp.get("has_salary") or ""),
        fp.get("source") or "", "pro" if is_pro else "free",
    ]
    return f"vacancy:list:{':'.join(parts)}"


def _is_pro_user(user: User | None) -> bool:
    """Return True if user has Pro subscription or is admin."""
    if user is None:
        return False
    return user.is_admin or getattr(user, "subscription_plan", "free") == "pro"


@router.get("/vacancies", response_model=VacancyListResponse)
async def get_vacancies(
    limit: int = Query(default=100, ge=1, le=200),
    page: int = Query(default=1, ge=1),
    sort_by: str = Query(default="date"),
    fp: dict = Depends(_vacancy_filter_params),
    db: AsyncSession = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
):
    is_pro = _is_pro_user(current_user)
    cache_key = _vacancies_cache_key(page, limit, sort_by, fp, is_pro)
    cached = await cache_get(cache_key)
    if cached:
        return cached

    base = select(Vacancy).where(Vacancy.archived == False)
    count_base = select(func.count()).select_from(Vacancy).where(Vacancy.archived == False)

    if not is_pro:
        base = base.where(Vacancy.source != "manual")
        count_base = count_base.where(Vacancy.source != "manual")

    filters = _build_vacancy_filters(
        fp["search"], fp["direction"], fp["experience"], fp["area"],
        fp["salary_from"], fp["salary_to"], fp["skill"], fp["has_salary"],
        fp.get("source"),
    )
    if filters:
        combined = and_(*filters)
        base = base.where(combined)
        count_base = count_base.where(combined)

    total = (await db.execute(count_base)).scalar() or 0
    offset = (page - 1) * limit
    result = await db.execute(base.order_by(_vacancy_sort_order(sort_by)).limit(limit).offset(offset))

    response = VacancyListResponse(
        data=[_vacancy_to_schema(v) for v in result.scalars().all()], total=total,
    )
    await cache_set(cache_key, response.model_dump(), 60)
    return response


@router.get("/vacancies/filters")
async def get_filter_options(db: AsyncSession = Depends(get_db)):
    """Available filter values for the UI (cached 5 min)."""
    cached = await cache_get("vacancy:filters")
    if cached:
        return cached

    # Single query: direction + experience + area combined with skills
    active = Vacancy.archived == False

    # Combined aggregation query (1 round-trip for dir/exp/area)
    dir_q = await db.execute(
        select(Vacancy.direction, Vacancy.experience, Vacancy.area, Vacancy.key_skills).where(active)
    )
    rows = dir_q.fetchall()

    dir_counts: dict[str, int] = {}
    exp_counts: dict[str, int] = {}
    area_counts: dict[str, int] = {}
    skill_counts: dict[str, int] = {}

    for direction, experience, area, skills_list in rows:
        dir_counts[direction] = dir_counts.get(direction, 0) + 1
        exp_counts[experience] = exp_counts.get(experience, 0) + 1
        area_counts[area] = area_counts.get(area, 0) + 1
        if skills_list:
            for s in skills_list:
                skill_counts[s] = skill_counts.get(s, 0) + 1

    directions = sorted(
        [{"value": k, "count": v} for k, v in dir_counts.items()], key=lambda x: x["count"], reverse=True
    )
    experiences = sorted(
        [{"value": k, "count": v} for k, v in exp_counts.items()], key=lambda x: x["count"], reverse=True
    )
    areas = sorted([{"value": k, "count": v} for k, v in area_counts.items()], key=lambda x: x["count"], reverse=True)
    top_skills = sorted(skill_counts.items(), key=lambda x: x[1], reverse=True)[:50]
    skills = [{"value": s, "count": c} for s, c in top_skills]

    result = {"directions": directions, "experiences": experiences, "areas": areas, "skills": skills}
    await cache_set("vacancy:filters", result, 300)
    return result


@router.get("/vacancies/{vacancy_id}", response_model=VacancyDetailSchema)
async def get_vacancy_detail(vacancy_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Vacancy).where(Vacancy.id == vacancy_id))
    v = result.scalar_one_or_none()
    if not v:
        raise HTTPException(status_code=404, detail="Вакансия не найдена")

    company_desc = None
    company_website = None
    company_industry = None
    company_city = None
    company_employee_count = None

    if v.source == "employer" and v.created_by:
        cp_result = await db.execute(select(CompanyProfile).where(CompanyProfile.user_id == v.created_by))
        cp = cp_result.scalar_one_or_none()
        if cp:
            company_desc = cp.description
            company_website = cp.website
            company_industry = cp.industry
            company_city = cp.city
            company_employee_count = cp.employee_count

    return VacancyDetailSchema(
        id=v.id,
        title=v.title,
        company=v.company,
        employer_id=v.employer_id,
        employer_url=v.employer_url,
        employer_logo=v.employer_logo,
        salary_from=v.salary_from,
        salary_to=v.salary_to,
        salary_currency=v.salary_currency,
        salary_period=v.salary_period,
        experience=v.experience,
        key_skills=v.key_skills or [],
        area=v.area,
        published_at=v.published_at.isoformat(),
        url=v.url,
        direction=v.direction,
        description=v.description,
        title_en=v.title_en,
        description_en=v.description_en,
        source=v.source or "hh",
        company_description=company_desc,
        company_website=company_website,
        company_industry=company_industry,
        company_city=company_city,
        company_employee_count=company_employee_count,
    )


@router.post("/vacancies/{vacancy_id}/apply")
async def apply_to_vacancy(
    vacancy_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Candidate applies to an employer vacancy."""
    result = await db.execute(select(Vacancy).where(Vacancy.id == vacancy_id))
    vacancy = result.scalar_one_or_none()
    if not vacancy:
        raise HTTPException(status_code=404, detail="Vacancy not found")
    if vacancy.source != "employer" or not vacancy.created_by:
        raise HTTPException(status_code=400, detail="Can only apply to employer vacancies")

    # Check if already applied
    existing = await db.execute(
        select(InterviewInvitation).where(
            InterviewInvitation.candidate_id == user.id,
            InterviewInvitation.vacancy_id == vacancy_id,
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Already applied")

    invitation = InterviewInvitation(
        employer_id=vacancy.created_by,
        candidate_id=user.id,
        vacancy_id=vacancy_id,
        message=None,
        status="pending",
        initiated_by="candidate",
    )
    db.add(invitation)
    await db.commit()
    await db.refresh(invitation)

    # Notify employer via WS
    from app.api.ws import manager

    await manager.send_to_user(
        vacancy.created_by,
        {
            "type": "new_invitation",
            "invitation_id": invitation.id,
            "initiated_by": "candidate",
            "vacancy_title": vacancy.title,
            "candidate_name": user.name,
        },
    )

    import asyncio  # noqa: PLC0415

    from app.services.push_service import notify_user_push  # noqa: PLC0415

    asyncio.create_task(notify_user_push(
        vacancy.created_by,
        title="Новый отклик на вакансию",
        body=f"{user.name}: {vacancy.title}",
        url="/employer/invitations",
    ))

    return {"status": "applied"}
