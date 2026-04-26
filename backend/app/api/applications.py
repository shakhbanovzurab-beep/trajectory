"""Эндпоинты откликов: студент создаёт/отзывает, employer меняет статус."""

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models.application import Application
from app.models.user import User
from app.models.vacancy import Vacancy
from app.schemas.application import (
    ApplicationCreate,
    ApplicationPublic,
    ApplicationStatusUpdate,
)
from app.services import application_service
from app.services.auth_service import get_current_user

router = APIRouter(tags=["applications"])


async def _student_summary(session: AsyncSession, student_ids: set[int]) -> dict[int, dict]:
    if not student_ids:
        return {}
    result = await session.execute(
        select(User.id, User.full_name, User.username).where(User.id.in_(student_ids))
    )
    return {row[0]: {"full_name": row[1] or "", "username": row[2]} for row in result}


async def _vacancy_titles(session: AsyncSession, vacancy_ids: set[int]) -> dict[int, dict]:
    if not vacancy_ids:
        return {}
    result = await session.execute(
        select(Vacancy.id, Vacancy.title, Vacancy.employer_id).where(
            Vacancy.id.in_(vacancy_ids)
        )
    )
    return {row[0]: {"title": row[1], "employer_id": row[2]} for row in result}


def _to_public(
    app: Application, students: dict[int, dict], vacancies: dict[int, dict]
) -> ApplicationPublic:
    payload = ApplicationPublic.model_validate(app)
    student = students.get(app.student_id, {})
    payload.student_full_name = student.get("full_name", "")
    payload.student_username = student.get("username")
    info = vacancies.get(app.vacancy_id, {})
    payload.vacancy_title = info.get("title", "")
    payload.vacancy_employer_id = info.get("employer_id", 0)
    return payload


@router.post(
    "/api/applications",
    response_model=ApplicationPublic,
    status_code=status.HTTP_201_CREATED,
)
async def apply(
    data: ApplicationCreate,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> ApplicationPublic:
    app = await application_service.apply(session, current, data)
    students = await _student_summary(session, {app.student_id})
    titles = await _vacancy_titles(session, {app.vacancy_id})
    return _to_public(app, students, titles)


@router.get("/api/me/applications", response_model=list[ApplicationPublic])
async def my_applications(
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> list[ApplicationPublic]:
    apps = await application_service.list_for_student(session, current)
    students = await _student_summary(session, {a.student_id for a in apps})
    titles = await _vacancy_titles(session, {a.vacancy_id for a in apps})
    return [_to_public(a, students, titles) for a in apps]


@router.delete("/api/me/applications/{application_id}", response_model=ApplicationPublic)
async def withdraw_application(
    application_id: int,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> ApplicationPublic:
    app = await application_service.withdraw(session, application_id, current)
    students = await _student_summary(session, {app.student_id})
    titles = await _vacancy_titles(session, {app.vacancy_id})
    return _to_public(app, students, titles)


@router.get(
    "/api/employer/vacancies/{vacancy_id}/applications",
    response_model=list[ApplicationPublic],
)
async def list_applications(
    vacancy_id: int,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> list[ApplicationPublic]:
    apps = await application_service.list_for_vacancy(session, vacancy_id, current)
    students = await _student_summary(session, {a.student_id for a in apps})
    titles = await _vacancy_titles(session, {a.vacancy_id for a in apps})
    return [_to_public(a, students, titles) for a in apps]


@router.get("/api/employer/applications", response_model=list[ApplicationPublic])
async def list_employer_applications(
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> list[ApplicationPublic]:
    apps = await application_service.list_for_employer(session, current)
    students = await _student_summary(session, {a.student_id for a in apps})
    titles = await _vacancy_titles(session, {a.vacancy_id for a in apps})
    return [_to_public(a, students, titles) for a in apps]


@router.patch(
    "/api/employer/applications/{application_id}/status", response_model=ApplicationPublic
)
async def update_status(
    application_id: int,
    data: ApplicationStatusUpdate,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> ApplicationPublic:
    app = await application_service.update_status(
        session, application_id, current, data.status
    )
    students = await _student_summary(session, {app.student_id})
    titles = await _vacancy_titles(session, {app.vacancy_id})
    return _to_public(app, students, titles)
