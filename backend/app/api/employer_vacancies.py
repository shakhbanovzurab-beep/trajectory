import uuid
import logging
from datetime import datetime
from typing import List

from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.utils.sql import escape_like
from app.models.user import User
from app.models.vacancy import Vacancy
from app.models.company_profile import CompanyProfile
from app.models.interview_invitation import InterviewInvitation
from app.services.auth_service import get_employer_user
from app.services.company_member_service import resolve_owner_id
from app.api.employer_helpers import (
    parse_csv, parse_xlsx, parse_xml,
    CandidateRecommendation, vector_search_candidates,
    score_candidate, to_recommendation,
)
from app.schemas.employer import (
    EmployerVacancyCreate,
    EmployerVacancyUpdate,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/employer", tags=["employer"])


# ── Employer Vacancies ───────────────────────────────────────────


@router.get("/vacancies")
async def get_employer_vacancies(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: str = "",
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    query = select(Vacancy).where(
        Vacancy.created_by == owner_id,
        Vacancy.source == "employer",
    )
    if search:
        query = query.where(Vacancy.title.ilike(f"%{escape_like(search)}%"))

    count_q = select(func.count()).select_from(query.subquery())
    total = (await db.execute(count_q)).scalar() or 0

    query = query.order_by(Vacancy.created_at.desc()).offset((page - 1) * limit).limit(limit)
    result = await db.execute(query)
    vacancies = result.scalars().all()

    return {
        "data": [
            {
                "id": v.id,
                "title": v.title,
                "company": v.company,
                "salary_from": v.salary_from,
                "salary_to": v.salary_to,
                "experience": v.experience,
                "area": v.area,
                "direction": v.direction,
                "key_skills": v.key_skills,
                "archived": v.archived,
                "published_at": v.published_at.isoformat() if v.published_at else None,
                "created_at": v.created_at.isoformat() if v.created_at else None,
            }
            for v in vacancies
        ],
        "total": total,
    }


@router.post("/vacancies")
async def create_employer_vacancy(
    data: EmployerVacancyCreate,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    profile_result = await db.execute(select(CompanyProfile).where(CompanyProfile.user_id == owner_id))
    profile = profile_result.scalar_one_or_none()

    vacancy = Vacancy(
        id=str(uuid.uuid4()),
        title=data.title,
        company=data.company,
        salary_from=data.salary_from,
        salary_to=data.salary_to,
        salary_currency=data.salary_currency,
        experience=data.experience,
        key_skills=data.key_skills,
        description=data.description,
        area=data.area,
        direction=data.direction,
        url="",
        published_at=datetime.utcnow(),
        source="employer",
        created_by=owner_id,
        employer_logo=profile.logo_url if profile else None,
        employer_url=profile.website if profile else None,
    )
    from app.services.embedding_service import embed_vacancy
    vacancy.embedding = embed_vacancy(vacancy)

    db.add(vacancy)
    await db.commit()
    await db.refresh(vacancy)
    return {"id": vacancy.id, "title": vacancy.title}


@router.get("/vacancies/{vacancy_id}")
async def get_employer_vacancy(
    vacancy_id: str,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    result = await db.execute(select(Vacancy).where(Vacancy.id == vacancy_id, Vacancy.created_by == owner_id))
    vacancy = result.scalar_one_or_none()
    if not vacancy:
        raise HTTPException(status_code=404, detail="Vacancy not found")
    return {
        "id": vacancy.id,
        "title": vacancy.title,
        "company": vacancy.company,
        "salary_from": vacancy.salary_from,
        "salary_to": vacancy.salary_to,
        "salary_currency": vacancy.salary_currency,
        "experience": vacancy.experience,
        "key_skills": vacancy.key_skills,
        "description": vacancy.description,
        "area": vacancy.area,
        "direction": vacancy.direction,
        "archived": vacancy.archived,
        "published_at": vacancy.published_at.isoformat() if vacancy.published_at else None,
    }


@router.get("/vacancies/{vacancy_id}/analytics")
async def vacancy_analytics(
    vacancy_id: str,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    """Return view/apply/favorite stats for an employer vacancy."""
    from app.models.vacancy_interaction import VacancyInteraction
    from app.models.favorite_vacancy import FavoriteVacancy

    owner_id = await resolve_owner_id(db, user)
    result = await db.execute(
        select(Vacancy.id).where(Vacancy.id == vacancy_id, Vacancy.created_by == owner_id)
    )
    if not result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Vacancy not found")

    counts = await db.execute(
        select(VacancyInteraction.action, func.count())
        .where(VacancyInteraction.vacancy_id == vacancy_id)
        .group_by(VacancyInteraction.action)
    )
    stats = {row[0]: row[1] for row in counts.fetchall()}

    fav_count = await db.execute(
        select(func.count()).where(FavoriteVacancy.vacancy_id == vacancy_id)
    )
    inv_count = await db.execute(
        select(func.count()).where(
            InterviewInvitation.vacancy_id == vacancy_id,
            InterviewInvitation.initiated_by == "candidate",
        )
    )

    return {
        "views": stats.get("view", 0),
        "applies_external": stats.get("apply", 0),
        "applies_internal": inv_count.scalar() or 0,
        "favorites": fav_count.scalar() or 0,
        "skips": stats.get("skip", 0),
    }


@router.get("/vacancies/{vacancy_id}/tips")
async def vacancy_improvement_tips(
    vacancy_id: str,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    """Auto-suggest improvements to a vacancy description."""
    owner_id = await resolve_owner_id(db, user)
    result = await db.execute(
        select(Vacancy).where(Vacancy.id == vacancy_id, Vacancy.created_by == owner_id)
    )
    vacancy = result.scalar_one_or_none()
    if not vacancy:
        raise HTTPException(status_code=404, detail="Vacancy not found")
    from app.api.employer_helpers import generate_vacancy_tips
    return {"tips": generate_vacancy_tips(vacancy)}


@router.put("/vacancies/{vacancy_id}")
async def update_employer_vacancy(
    vacancy_id: str,
    data: EmployerVacancyUpdate,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    result = await db.execute(select(Vacancy).where(Vacancy.id == vacancy_id, Vacancy.created_by == owner_id))
    vacancy = result.scalar_one_or_none()
    if not vacancy:
        raise HTTPException(status_code=404, detail="Vacancy not found")

    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(vacancy, field, value)
    await db.commit()
    await db.refresh(vacancy)
    return {"id": vacancy.id, "title": vacancy.title}


@router.delete("/vacancies/{vacancy_id}")
async def archive_employer_vacancy(
    vacancy_id: str,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    result = await db.execute(select(Vacancy).where(Vacancy.id == vacancy_id, Vacancy.created_by == owner_id))
    vacancy = result.scalar_one_or_none()
    if not vacancy:
        raise HTTPException(status_code=404, detail="Vacancy not found")
    vacancy.archived = True
    await db.commit()
    return {"archived": True}


class BulkVacancyAction(BaseModel):
    ids: List[str]
    action: str  # archive, unarchive, delete


@router.post("/vacancies/bulk")
async def bulk_vacancy_action(
    payload: BulkVacancyAction,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    if payload.action not in ("archive", "unarchive", "delete"):
        raise HTTPException(status_code=400, detail="Invalid action")

    owner_id = await resolve_owner_id(db, user)
    result = await db.execute(select(Vacancy).where(Vacancy.id.in_(payload.ids), Vacancy.created_by == owner_id))
    vacancies = list(result.scalars().all())

    if payload.action == "archive":
        for v in vacancies:
            v.archived = True
    elif payload.action == "unarchive":
        for v in vacancies:
            v.archived = False
    elif payload.action == "delete":
        for v in vacancies:
            await db.delete(v)

    await db.commit()
    return {"affected": len(vacancies)}


@router.post("/vacancies/import")
async def import_vacancies(
    file: UploadFile = File(...),
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    """Import vacancies from CSV, XLSX, or XML file."""
    content = await file.read()
    filename = (file.filename or "").lower()

    try:
        if filename.endswith(".csv"):
            parsed = parse_csv(content)
        elif filename.endswith((".xlsx", ".xls")):
            parsed = parse_xlsx(content)
        elif filename.endswith(".xml"):
            parsed = parse_xml(content)
        else:
            raise HTTPException(status_code=400, detail="Unsupported file format. Use CSV, XLSX, or XML.")
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Import parse error: %s", e)
        raise HTTPException(status_code=400, detail=f"Failed to parse file: {str(e)}")

    if not parsed:
        raise HTTPException(status_code=400, detail="No valid vacancies found in file")

    owner_id = await resolve_owner_id(db, user)
    profile_result = await db.execute(select(CompanyProfile).where(CompanyProfile.user_id == owner_id))
    profile = profile_result.scalar_one_or_none()

    from app.services.embedding_service import embed_vacancy

    created = 0
    for row in parsed:
        vacancy = Vacancy(
            id=str(uuid.uuid4()),
            title=row["title"],
            company=row.get("company") or (profile.company_name if profile else ""),
            salary_from=row.get("salary_from"),
            salary_to=row.get("salary_to"),
            experience=row.get("experience", "noExperience"),
            key_skills=row.get("key_skills", []),
            description=row.get("description"),
            area=row.get("area", ""),
            direction=row.get("direction", "Other"),
            url="",
            published_at=datetime.utcnow(),
            source="employer",
            created_by=owner_id,
            employer_logo=profile.logo_url if profile else None,
            employer_url=profile.website if profile else None,
        )
        vacancy.embedding = embed_vacancy(vacancy)
        db.add(vacancy)
        created += 1

    await db.commit()
    return {"imported": created, "total_rows": len(parsed)}


@router.get("/vacancies/{vacancy_id}/recommendations", response_model=list[CandidateRecommendation])
async def get_vacancy_recommendations(
    vacancy_id: str,
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=50),
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    """AI-powered candidate recommendations for a specific vacancy."""
    owner_id = await resolve_owner_id(db, user)
    result = await db.execute(select(Vacancy).where(Vacancy.id == vacancy_id, Vacancy.created_by == owner_id))
    vacancy = result.scalar_one_or_none()
    if not vacancy:
        raise HTTPException(status_code=404, detail="Vacancy not found")

    neural = await _recsys_candidates(db, vacancy, page, limit)
    if neural is not None:
        return neural

    matches = await vector_search_candidates(db, vacancy, pool_size=50)
    if not matches:
        return []

    scored = []
    for c, dist in matches:
        sc, expl = score_candidate(vacancy, c, dist)
        scored.append((c, sc, expl))
    scored.sort(key=lambda x: x[1], reverse=True)

    start = (page - 1) * limit
    page_items = scored[start: start + limit]
    results = [
        {"candidate": c, "match_score": sc, "explanation": ex}
        for c, sc, ex in page_items
    ]
    return [to_recommendation(item) for item in results]


async def _recsys_candidates(db, vacancy, page: int, limit: int):
    """Neural candidate ranking via the recsys service; None to fall back."""
    from app.services import recsys_client

    ranked = await recsys_client.recommend_students(vacancy, top_k=page * limit)
    if not ranked:
        return None
    window = ranked[(page - 1) * limit: page * limit]
    ids = [r["student_id"] for r in window]
    rows = (await db.execute(select(User).where(User.id.in_(ids)))).scalars().all()
    by_id = {u.id: u for u in rows}
    results = [
        {"candidate": by_id[r["student_id"]], "match_score": r["match_score"],
         "explanation": "Подобрано нейросетевым ядром по требованиям вакансии"}
        for r in window if r["student_id"] in by_id
    ]
    return [to_recommendation(item) for item in results]
