"""Эндпоинты вакансий — employer-CRUD + публичный feed для студента."""

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models.application import Application
from app.models.employer_profile import EmployerProfile
from app.models.user import User
from app.models.vacancy import Vacancy
from app.schemas.vacancy import VacancyPayload, VacancyPublic
from app.services import vacancy_service
from app.services.auth_service import get_current_user

router = APIRouter(tags=["vacancies"])


async def _company_names(session: AsyncSession, employer_ids: set[int]) -> dict[int, str]:
    if not employer_ids:
        return {}
    result = await session.execute(
        select(EmployerProfile.user_id, EmployerProfile.company_name).where(
            EmployerProfile.user_id.in_(employer_ids)
        )
    )
    return {row[0]: row[1] for row in result}


def _to_public(vacancy: Vacancy, names: dict[int, str]) -> VacancyPublic:
    payload = VacancyPublic.model_validate(vacancy)
    payload.employer_name = names.get(vacancy.employer_id, "")
    return payload


@router.get("/api/employer/vacancies", response_model=list[VacancyPublic])
async def list_employer_vacancies(
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> list[VacancyPublic]:
    rows = await vacancy_service.list_for_employer(session, current)
    names = await _company_names(session, {v.employer_id for v in rows})
    return [_to_public(v, names) for v in rows]


@router.post(
    "/api/employer/vacancies",
    response_model=VacancyPublic,
    status_code=status.HTTP_201_CREATED,
)
async def create_vacancy(
    data: VacancyPayload,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> VacancyPublic:
    vacancy = await vacancy_service.create(session, current, data)
    names = await _company_names(session, {vacancy.employer_id})
    return _to_public(vacancy, names)


@router.put("/api/employer/vacancies/{vacancy_id}", response_model=VacancyPublic)
async def update_vacancy(
    vacancy_id: int,
    data: VacancyPayload,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> VacancyPublic:
    vacancy = await vacancy_service.update(session, vacancy_id, current, data)
    names = await _company_names(session, {vacancy.employer_id})
    return _to_public(vacancy, names)


@router.delete("/api/employer/vacancies/{vacancy_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_vacancy(
    vacancy_id: int,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> None:
    await vacancy_service.delete(session, vacancy_id, current)


@router.post("/api/employer/vacancies/{vacancy_id}/publish", response_model=VacancyPublic)
async def publish_vacancy(
    vacancy_id: int,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> VacancyPublic:
    vacancy = await vacancy_service.publish(session, vacancy_id, current)
    names = await _company_names(session, {vacancy.employer_id})
    return _to_public(vacancy, names)


@router.post("/api/employer/vacancies/{vacancy_id}/close", response_model=VacancyPublic)
async def close_vacancy(
    vacancy_id: int,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> VacancyPublic:
    vacancy = await vacancy_service.close(session, vacancy_id, current)
    names = await _company_names(session, {vacancy.employer_id})
    return _to_public(vacancy, names)


@router.get("/api/vacancies", response_model=list[VacancyPublic])
async def list_public_vacancies(
    search: str | None = Query(default=None, max_length=120),
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> list[VacancyPublic]:
    rows = await vacancy_service.list_for_student(session, current, search)
    names = await _company_names(session, {v.employer_id for v in rows})
    applied_ids = await _student_applied_vacancy_ids(session, current.id)
    items = [_to_public(v, names) for v in rows if v.id not in applied_ids]
    return items


@router.get("/api/vacancies/{vacancy_id}", response_model=VacancyPublic)
async def get_vacancy(
    vacancy_id: int,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> VacancyPublic:
    vacancy = await vacancy_service.get_visible(session, vacancy_id, current)
    names = await _company_names(session, {vacancy.employer_id})
    return _to_public(vacancy, names)


async def _student_applied_vacancy_ids(session: AsyncSession, student_id: int) -> set[int]:
    result = await session.execute(
        select(Application.vacancy_id).where(Application.student_id == student_id)
    )
    return {row[0] for row in result}
