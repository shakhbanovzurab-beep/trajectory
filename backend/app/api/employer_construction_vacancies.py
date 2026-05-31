"""Construction-domain vacancy CRUD for employers (Phase 1).

This is a *separate* router from the legacy ``employer_vacancies.py``.
It adds construction-specific fields (tools with levels, documentation
sections, object types, normative docs, etc.) while still writing to the
shared ``vacancies`` table.
"""

import uuid
import logging
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.models.vacancy import Vacancy
from app.models.company_profile import CompanyProfile
from app.services.auth_service import get_employer_user
from app.services.company_member_service import resolve_owner_id
from app.services.direction_classifier_construction import (
    VALID_DIRECTIONS_CONSTRUCTION,
)
from app.utils.sql import escape_like

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/employer/construction-vacancies", tags=["employer", "construction"])


# ── Schemas ─────────────────────────────────────────────────────────


class ToolRequirement(BaseModel):
    tool_slug: str
    min_level: int = Field(ge=1, le=5, default=1)
    must: bool = False


class ConstructionVacancyCreate(BaseModel):
    title: str = Field(min_length=2, max_length=300)
    company: str = Field(min_length=1, max_length=300)
    description: str | None = None
    area: str = ""
    direction: str = "Other"
    # Construction-specific
    position_type: str | None = Field(default=None, max_length=30)
    target_courses: list[int] | None = None
    documentation_section: list[str] | None = None
    object_types: list[str] | None = None
    work_format: list[str] | None = None
    duration_weeks: int | None = Field(default=None, ge=1, le=52)
    hours_per_week: int | None = Field(default=None, ge=1, le=60)
    start_date: str | None = None  # ISO date string
    end_date: str | None = None
    required_tools: list[ToolRequirement] = Field(default_factory=list)
    required_normatives: list[str] | None = None
    required_ai: list[str] | None = None
    required_soft_skills: list[str] | None = None
    selection_stages: list[str] | None = None
    compensation: dict | None = None
    # Standard fields
    salary_from: int | None = None
    salary_to: int | None = None
    salary_currency: str | None = "RUR"
    experience: str = "noExperience"
    key_skills: list[str] = Field(default_factory=list)


class ConstructionVacancyUpdate(BaseModel):
    title: str | None = None
    company: str | None = None
    description: str | None = None
    area: str | None = None
    direction: str | None = None
    position_type: str | None = None
    target_courses: list[int] | None = None
    documentation_section: list[str] | None = None
    object_types: list[str] | None = None
    work_format: list[str] | None = None
    duration_weeks: int | None = None
    hours_per_week: int | None = None
    start_date: str | None = None
    end_date: str | None = None
    required_tools: list[ToolRequirement] | None = None
    required_normatives: list[str] | None = None
    required_ai: list[str] | None = None
    required_soft_skills: list[str] | None = None
    selection_stages: list[str] | None = None
    compensation: dict | None = None
    salary_from: int | None = None
    salary_to: int | None = None
    salary_currency: str | None = None
    experience: str | None = None
    key_skills: list[str] | None = None


# ── Helpers ──────────────────────────────────────────────────────────


def _parse_date(s: str | None):
    """Parse an ISO date string, returning None on failure."""
    if not s:
        return None
    try:
        from datetime import date
        return date.fromisoformat(s)
    except (ValueError, TypeError):
        return None


def _vacancy_to_dict(v: Vacancy) -> dict:
    """Serialize a vacancy to a JSON-friendly dict with construction fields."""
    return {
        "id": v.id,
        "title": v.title,
        "company": v.company,
        "description": v.description,
        "area": v.area,
        "direction": v.direction,
        "salary_from": v.salary_from,
        "salary_to": v.salary_to,
        "salary_currency": v.salary_currency,
        "experience": v.experience,
        "key_skills": v.key_skills or [],
        "archived": v.archived,
        "position_type": v.position_type,
        "target_courses": v.target_courses,
        "documentation_section": v.documentation_section,
        "object_types": v.object_types,
        "work_format": v.work_format,
        "duration_weeks": v.duration_weeks,
        "hours_per_week": v.hours_per_week,
        "start_date": v.start_date.isoformat() if v.start_date else None,
        "end_date": v.end_date.isoformat() if v.end_date else None,
        "required_tools": v.required_tools,
        "required_normatives": v.required_normatives,
        "required_ai": v.required_ai,
        "required_soft_skills": v.required_soft_skills,
        "selection_stages": v.selection_stages,
        "compensation": v.compensation,
        "published_at": v.published_at.isoformat() if v.published_at else None,
        "created_at": v.created_at.isoformat() if v.created_at else None,
    }


# ── CRUD endpoints ──────────────────────────────────────────────────


@router.get("")
async def list_construction_vacancies(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: str = "",
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    """List employer's construction vacancies (those with position_type set)."""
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
        "data": [_vacancy_to_dict(v) for v in vacancies],
        "total": total,
    }


@router.post("")
async def create_construction_vacancy(
    data: ConstructionVacancyCreate,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    """Create a new construction-domain vacancy."""
    owner_id = await resolve_owner_id(db, user)
    profile_result = await db.execute(
        select(CompanyProfile).where(CompanyProfile.user_id == owner_id)
    )
    profile = profile_result.scalar_one_or_none()

    vacancy = Vacancy(
        id=str(uuid.uuid4()),
        title=data.title,
        company=data.company,
        description=data.description,
        area=data.area,
        direction=data.direction,
        salary_from=data.salary_from,
        salary_to=data.salary_to,
        salary_currency=data.salary_currency,
        experience=data.experience,
        key_skills=data.key_skills,
        url="",
        published_at=datetime.utcnow(),
        source="employer",
        created_by=owner_id,
        employer_logo=profile.logo_url if profile else None,
        employer_url=profile.website if profile else None,
        # Construction fields
        position_type=data.position_type,
        target_courses=data.target_courses,
        documentation_section=data.documentation_section,
        object_types=data.object_types,
        work_format=data.work_format,
        duration_weeks=data.duration_weeks,
        hours_per_week=data.hours_per_week,
        start_date=_parse_date(data.start_date),
        end_date=_parse_date(data.end_date),
        required_tools=[t.model_dump() for t in data.required_tools] if data.required_tools else None,
        required_normatives=data.required_normatives,
        required_ai=data.required_ai,
        required_soft_skills=data.required_soft_skills,
        selection_stages=data.selection_stages,
        compensation=data.compensation,
    )

    from app.services.embedding_service import embed_vacancy
    vacancy.embedding = embed_vacancy(vacancy)

    db.add(vacancy)
    await db.commit()
    await db.refresh(vacancy)
    return {"id": vacancy.id, "title": vacancy.title}


@router.get("/{vacancy_id}")
async def get_construction_vacancy(
    vacancy_id: str,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    result = await db.execute(
        select(Vacancy).where(Vacancy.id == vacancy_id, Vacancy.created_by == owner_id)
    )
    vacancy = result.scalar_one_or_none()
    if not vacancy:
        raise HTTPException(status_code=404, detail="Vacancy not found")
    return _vacancy_to_dict(vacancy)


@router.put("/{vacancy_id}")
async def update_construction_vacancy(
    vacancy_id: str,
    data: ConstructionVacancyUpdate,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    result = await db.execute(
        select(Vacancy).where(Vacancy.id == vacancy_id, Vacancy.created_by == owner_id)
    )
    vacancy = result.scalar_one_or_none()
    if not vacancy:
        raise HTTPException(status_code=404, detail="Vacancy not found")

    update_data = data.model_dump(exclude_unset=True)

    # Handle date fields
    if "start_date" in update_data:
        update_data["start_date"] = _parse_date(update_data["start_date"])
    if "end_date" in update_data:
        update_data["end_date"] = _parse_date(update_data["end_date"])
    # Serialize tool requirements
    if "required_tools" in update_data and update_data["required_tools"] is not None:
        update_data["required_tools"] = [
            t.model_dump() if hasattr(t, "model_dump") else t
            for t in update_data["required_tools"]
        ]

    for field, value in update_data.items():
        setattr(vacancy, field, value)

    # Re-embed after update
    from app.services.embedding_service import embed_vacancy
    vacancy.embedding = embed_vacancy(vacancy)

    await db.commit()
    await db.refresh(vacancy)
    return {"id": vacancy.id, "title": vacancy.title}


@router.get("/catalogues/options")
async def get_construction_catalogues():
    """Return all construction catalogue options for the vacancy form."""
    from app.catalogues.construction.roles import as_options as roles_options
    from app.catalogues.construction.tools import as_options as tools_options, levels_as_options
    from app.catalogues.construction.documentation_sections import as_options as doc_options
    from app.catalogues.construction.normative_docs import as_options as norm_options
    from app.catalogues.construction.enums import (
        POSITION_TYPES, WORK_FORMATS, OBJECT_TYPES,
    )

    return {
        "roles": roles_options(),
        "tools": tools_options(),
        "tool_levels": levels_as_options(),
        "documentation_sections": doc_options(),
        "normative_docs": norm_options(),
        "position_types": POSITION_TYPES,
        "work_formats": WORK_FORMATS,
        "object_types": OBJECT_TYPES,
        "directions": [{"value": d, "label": d} for d in VALID_DIRECTIONS_CONSTRUCTION],
    }
