"""Эндпоинт рекомендаций для студента."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models.employer_profile import EmployerProfile
from app.models.user import User
from app.schemas.recommendation import ScoreComponentsPublic, VacancyRecommendation
from app.schemas.vacancy import VacancyPublic
from app.services import matching_service
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/api/me", tags=["recommendations"])


@router.get("/recommendations", response_model=list[VacancyRecommendation])
async def my_recommendations(
    limit: int = Query(default=10, ge=1, le=50),
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> list[VacancyRecommendation]:
    recs = await matching_service.recommend_for_student(session, current, limit)
    employer_ids = {rec.vacancy.employer_id for rec in recs}
    names = await _company_names(session, employer_ids)
    return [
        VacancyRecommendation(
            vacancy=_vacancy_public(rec.vacancy, names),
            score=round(rec.score, 4),
            components=ScoreComponentsPublic(
                skills=round(rec.components.skills, 4),
                course=round(rec.components.course, 4),
                direction=round(rec.components.direction, 4),
            ),
        )
        for rec in recs
    ]


async def _company_names(session: AsyncSession, employer_ids: set[int]) -> dict[int, str]:
    if not employer_ids:
        return {}
    result = await session.execute(
        select(EmployerProfile.user_id, EmployerProfile.company_name).where(
            EmployerProfile.user_id.in_(employer_ids)
        )
    )
    return {row[0]: row[1] for row in result}


def _vacancy_public(vacancy, names: dict[int, str]) -> VacancyPublic:
    payload = VacancyPublic.model_validate(vacancy)
    payload.employer_name = names.get(vacancy.employer_id, "")
    return payload
