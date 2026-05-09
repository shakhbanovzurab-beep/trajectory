"""Companies catalog for students — filterable list and detail card."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.construction_employer_profile import ConstructionEmployerProfile
from app.models.internship import InternshipApplication
from app.models.user import User
from app.schemas.internship import CompanyCard, CompanyDetail, ReviewOut
from app.services.auth_service import get_current_user
from app.services.internships import (
    matching_service as match_svc,
    period_service,
    review_service,
)

router = APIRouter(prefix="/internships", tags=["internships"])

_SORT_OPTIONS = {"match", "rating", "name"}


@router.get("/companies", response_model=list[CompanyCard])
async def list_companies(
    industry: str | None = Query(None),
    company_size: str | None = Query(None),
    paid_only: bool = Query(False),
    sort: str = Query("match"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[CompanyCard]:
    _ = paid_only  # filter ignored until per-period offers are stored
    if sort not in _SORT_OPTIONS:
        raise HTTPException(400, "Недопустимая сортировка")
    period = await period_service.get_current_active(db)
    rows = await _fetch_company_rows(db, industry=industry, company_size=company_size)
    score_map = await _score_map_for_student(
        db, period_id=(period.id if period else None), student_id=user.id,
    )
    apply_map = await _application_status_map(
        db, period_id=(period.id if period else None), student_id=user.id,
    )
    cards = [
        _to_card(u, p, score_map.get(u.id), apply_map.get(u.id))
        for u, p in rows
    ]
    cards = await _attach_ratings(db, cards)
    return _sort_cards(cards, sort)


@router.get("/companies/{user_id}", response_model=CompanyDetail)
async def company_detail(
    user_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CompanyDetail:
    target = await db.get(User, user_id)
    if target is None or not target.is_employer:
        raise HTTPException(404, "Компания не найдена")
    profile = await db.get(ConstructionEmployerProfile, user_id)
    avg = await review_service.avg_score_for_company(db, user_id)
    review_rows = await review_service.list_for_company(db, company_user_id=user_id)
    period = await period_service.get_current_active(db)
    apply_map = await _application_status_map(
        db, period_id=(period.id if period else None), student_id=user.id,
    )
    return _build_detail(
        target=target,
        profile=profile,
        avg_rating=avg,
        reviews=review_rows,
        application_status=apply_map.get(target.id),
    )


def _profile_basics(profile: ConstructionEmployerProfile | None) -> dict:
    if profile is None:
        return {}
    return {
        "legal_name": profile.legal_name,
        "brand_name": profile.brand_name,
        "inn": profile.inn,
        "ogrn": profile.ogrn,
        "legal_address": profile.legal_address,
        "website": profile.website,
        "logo_url": profile.logo_url,
        "company_size": profile.company_size,
        "description": profile.description,
        "decision_maker_role": profile.decision_maker_role,
    }


def _profile_collections(profile: ConstructionEmployerProfile | None) -> dict:
    return {
        "cities": profile.cities if profile else [],
        "company_type": profile.company_type if profile else [],
        "hr_contact": profile.hr_contact if profile else {},
        "decision_maker_contact": profile.decision_maker_contact if profile else {},
        "industry": (
            profile.company_type[0] if profile and profile.company_type else None
        ),
        "verified_at": (
            profile.verified_at.isoformat()
            if profile and profile.verified_at else None
        ),
    }


def _build_detail(
    *,
    target: User,
    profile: ConstructionEmployerProfile | None,
    avg_rating: float | None,
    reviews,
    application_status: str | None,
) -> CompanyDetail:
    return CompanyDetail(
        user_id=target.id,
        name=target.name,
        onboarding=target.onboarding,
        avg_rating=avg_rating,
        review_count=len(reviews),
        reviews=[ReviewOut.model_validate(r) for r in reviews],
        application_status=application_status,
        **_profile_basics(profile),
        **_profile_collections(profile),
    )


async def _fetch_company_rows(
    db: AsyncSession,
    *,
    industry: str | None,
    company_size: str | None,
) -> list[tuple[User, ConstructionEmployerProfile | None]]:
    stmt = select(User, ConstructionEmployerProfile).join(
        ConstructionEmployerProfile,
        ConstructionEmployerProfile.user_id == User.id,
        isouter=True,
    ).where(
        User.is_employer.is_(True),
        User.is_blocked.is_(False),
        User.id.notlike("bot:%"),
        ~User.email.endswith("@system.local"),
    )
    if company_size:
        stmt = stmt.where(ConstructionEmployerProfile.company_size == company_size)
    rows = await db.execute(stmt)
    items = [(u, p) for u, p in rows.all()]
    if industry:
        items = [
            (u, p) for (u, p) in items
            if p and p.company_type and industry in p.company_type
        ]
    return items


async def _score_map_for_student(
    db: AsyncSession, *, period_id: str | None, student_id: str,
) -> dict[str, float]:
    if period_id is None:
        return {}
    rows = await match_svc.list_companies_for_student(
        db, period_id=period_id, student_id=student_id, limit=1000,
    )
    return {r.company_user_id: r.score for r in rows}


def _to_card(
    user: User,
    profile: ConstructionEmployerProfile | None,
    match_score: float | None,
    application_status: str | None,
) -> CompanyCard:
    return CompanyCard(
        user_id=user.id,
        name=user.name,
        legal_name=profile.legal_name if profile else None,
        inn=profile.inn if profile else None,
        industry=(profile.company_type[0] if profile and profile.company_type else None),
        company_size=profile.company_size if profile else None,
        description=profile.description if profile else None,
        logo_url=profile.logo_url if profile else None,
        avg_rating=None,
        review_count=0,
        match_score=match_score,
        application_status=application_status,
    )


async def _application_status_map(
    db: AsyncSession, *, period_id: str | None, student_id: str,
) -> dict[str, str]:
    """Map company_user_id → status of latest student_apply from this student."""
    if period_id is None:
        return {}
    stmt = select(
        InternshipApplication.company_user_id, InternshipApplication.status,
    ).where(
        InternshipApplication.period_id == period_id,
        InternshipApplication.student_id == student_id,
        InternshipApplication.direction == "student_apply",
    ).order_by(InternshipApplication.applied_at.desc())
    rows = await db.execute(stmt)
    result: dict[str, str] = {}
    for company_user_id, status in rows.all():
        result.setdefault(company_user_id, status)
    return result


async def _attach_ratings(
    db: AsyncSession, cards: list[CompanyCard],
) -> list[CompanyCard]:
    for card in cards:
        avg = await review_service.avg_score_for_company(db, card.user_id)
        card.avg_rating = avg
    return cards


def _sort_cards(cards: list[CompanyCard], sort: str) -> list[CompanyCard]:
    if sort == "match":
        return sorted(cards, key=lambda c: -(c.match_score or 0.0))
    if sort == "rating":
        return sorted(cards, key=lambda c: -(c.avg_rating or 0.0))
    return sorted(cards, key=lambda c: c.name.lower())
