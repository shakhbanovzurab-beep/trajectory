"""Companies catalog for students — filterable list and detail card."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.construction_employer_profile import ConstructionEmployerProfile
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
    score_map = await _score_map_for_student(db, period_id=(period.id if period else None), student_id=user.id)
    cards = [_to_card(u, p, score_map.get(u.id)) for u, p in rows]
    cards = await _attach_ratings(db, cards)
    return _sort_cards(cards, sort)


@router.get("/companies/{user_id}", response_model=CompanyDetail)
async def company_detail(
    user_id: str,
    _user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CompanyDetail:
    target = await db.get(User, user_id)
    if target is None or not target.is_employer:
        raise HTTPException(404, "Компания не найдена")
    profile = await db.get(ConstructionEmployerProfile, user_id)
    avg = await review_service.avg_score_for_company(db, user_id)
    review_rows = await review_service.list_for_company(db, company_user_id=user_id)
    return CompanyDetail(
        user_id=target.id,
        name=target.name,
        legal_name=profile.legal_name if profile else None,
        inn=profile.inn if profile else None,
        ogrn=profile.ogrn if profile else None,
        legal_address=profile.legal_address if profile else None,
        website=profile.website if profile else None,
        cities=profile.cities if profile else [],
        company_type=profile.company_type if profile else [],
        industry=(profile.company_type[0] if profile and profile.company_type else None),
        company_size=profile.company_size if profile else None,
        description=profile.description if profile else None,
        onboarding=target.onboarding,
        avg_rating=avg,
        review_count=len(review_rows),
        reviews=[ReviewOut.model_validate(r) for r in review_rows],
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
) -> CompanyCard:
    return CompanyCard(
        user_id=user.id,
        name=user.name,
        legal_name=profile.legal_name if profile else None,
        inn=profile.inn if profile else None,
        industry=(profile.company_type[0] if profile and profile.company_type else None),
        company_size=profile.company_size if profile else None,
        description=profile.description if profile else None,
        avg_rating=None,
        review_count=0,
        match_score=match_score,
    )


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
