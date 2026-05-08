"""Student catalog for companies — filterable list and detail card."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.construction_student_profile import ConstructionStudentProfile
from app.models.user import User
from app.schemas.internship import StudentCard, StudentDetail
from app.services.auth_service import get_current_user
from app.services.internships import matching_service as match_svc, period_service

router = APIRouter(prefix="/internships", tags=["internships"])


@router.get("/students", response_model=list[StudentCard])
async def list_students(
    skill: str | None = Query(None),
    course: int | None = Query(None),
    sort: str = Query("match"),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[StudentCard]:
    if not user.is_employer:
        raise HTTPException(403, "Доступ только для компаний")
    period = await period_service.get_current_active(db)
    rows = await _fetch_student_rows(db, course=course)
    score_map = await _score_map_for_company(
        db, period_id=(period.id if period else None), company_user_id=user.id,
    )
    cards = [_to_card(u, p, score_map.get(u.id)) for u, p in rows]
    if skill:
        skill_lower = skill.lower()
        cards = [c for c in cards if any(skill_lower in s.lower() for s in c.specialized_skills)]
    return _sort_cards(cards, sort)


@router.get("/students/{user_id}", response_model=StudentDetail)
async def student_detail(
    user_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StudentDetail:
    if not user.is_employer:
        raise HTTPException(403, "Доступ только для компаний")
    target = await db.get(User, user_id)
    if target is None or target.is_employer or target.id.startswith("bot:"):
        raise HTTPException(404, "Студент не найден")
    profile = await db.get(ConstructionStudentProfile, user_id)
    return StudentDetail(
        user_id=target.id,
        name=target.name,
        avatar_url=target.avatar_url,
        university=target.university,
        course=target.course,
        target_roles=profile.target_roles if profile else [],
        specialized_skills=profile.specialized_skills if profile else [],
        soft_skills=profile.soft_skills if profile else [],
        documentation_sections=profile.documentation_sections if profile else [],
        object_types=profile.object_types if profile else [],
        tool_levels=profile.tool_levels if profile else {},
        languages=profile.languages if profile else [],
        work_format=profile.work_format if profile else [],
        pay_min=profile.pay_min if profile else None,
        onboarding=target.onboarding,
    )


async def _fetch_student_rows(
    db: AsyncSession, *, course: int | None,
) -> list[tuple[User, ConstructionStudentProfile | None]]:
    stmt = select(User, ConstructionStudentProfile).join(
        ConstructionStudentProfile,
        ConstructionStudentProfile.user_id == User.id,
        isouter=True,
    ).where(
        User.is_employer.is_(False),
        User.is_admin.is_(False),
        User.is_blocked.is_(False),
        User.id.notlike("bot:%"),
        ~User.email.endswith("@system.local"),
    )
    if course is not None:
        stmt = stmt.where(User.course == course)
    rows = await db.execute(stmt)
    return [(u, p) for u, p in rows.all()]


async def _score_map_for_company(
    db: AsyncSession, *, period_id: str | None, company_user_id: str,
) -> dict[str, float]:
    if period_id is None:
        return {}
    rows = await match_svc.list_students_for_company(
        db, period_id=period_id, company_user_id=company_user_id, limit=1000,
    )
    return {r.student_id: r.score for r in rows}


def _to_card(
    user: User,
    profile: ConstructionStudentProfile | None,
    match_score: float | None,
) -> StudentCard:
    return StudentCard(
        user_id=user.id,
        name=user.name,
        university=user.university,
        course=user.course,
        target_roles=profile.target_roles if profile else [],
        specialized_skills=profile.specialized_skills if profile else [],
        soft_skills=profile.soft_skills if profile else [],
        pay_min=profile.pay_min if profile else None,
        match_score=match_score,
    )


def _sort_cards(cards: list[StudentCard], sort: str) -> list[StudentCard]:
    if sort == "match":
        return sorted(cards, key=lambda c: -(c.match_score or 0.0))
    if sort == "course":
        return sorted(cards, key=lambda c: -(c.course or 0))
    return sorted(cards, key=lambda c: c.name.lower())
