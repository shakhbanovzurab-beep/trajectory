"""Отклики студента + смена статуса работодателем."""

from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.application import Application, ApplicationStatus
from app.models.user import User, UserRole
from app.models.vacancy import Vacancy, VacancyStatus, VacancyVisibility
from app.schemas.application import ApplicationCreate

# Допустимые переходы статусов работодателем.
_EMPLOYER_TRANSITIONS = {
    ApplicationStatus.new: {
        ApplicationStatus.shortlisted,
        ApplicationStatus.interview,
        ApplicationStatus.rejected,
    },
    ApplicationStatus.shortlisted: {
        ApplicationStatus.interview,
        ApplicationStatus.offer,
        ApplicationStatus.rejected,
    },
    ApplicationStatus.interview: {
        ApplicationStatus.offer,
        ApplicationStatus.rejected,
    },
    ApplicationStatus.offer: {
        ApplicationStatus.accepted,
        ApplicationStatus.rejected,
    },
}


def _timeline_entry(now: datetime, new_status: ApplicationStatus, actor_id: int) -> dict:
    return {"ts": now.isoformat(), "status": new_status.value, "actor_id": actor_id}


async def apply(session: AsyncSession, user: User, data: ApplicationCreate) -> Application:
    if user.role != UserRole.student:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Только для студентов")
    if not user.is_email_verified:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Подтвердите email")
    vacancy = await session.get(Vacancy, data.vacancy_id)
    if vacancy is None or vacancy.status != VacancyStatus.published:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Вакансия недоступна")
    if vacancy.visibility == VacancyVisibility.own_university:
        # NULL-вуз с обеих сторон — не совпадение, а fail-closed.
        if (
            vacancy.university_id is None
            or user.university_id is None
            or vacancy.university_id != user.university_id
        ):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Вакансия чужого вуза")
    now = datetime.now(UTC)
    application = Application(
        vacancy_id=vacancy.id,
        student_id=user.id,
        cover_letter=data.cover_letter,
        timeline=[_timeline_entry(now, ApplicationStatus.new, user.id)],
    )
    session.add(application)
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Вы уже откликались") from exc
    await session.refresh(application)
    return application


async def list_for_student(session: AsyncSession, user: User) -> list[Application]:
    if user.role != UserRole.student:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Только для студентов")
    result = await session.execute(
        select(Application)
        .where(Application.student_id == user.id)
        .order_by(Application.id.desc())
    )
    return list(result.scalars())


async def list_for_vacancy(
    session: AsyncSession, vacancy_id: int, user: User
) -> list[Application]:
    vacancy = await session.get(Vacancy, vacancy_id)
    if vacancy is None or vacancy.employer_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Вакансия не найдена")
    result = await session.execute(
        select(Application)
        .where(Application.vacancy_id == vacancy_id)
        .order_by(Application.id.desc())
    )
    return list(result.scalars())


async def list_for_employer(session: AsyncSession, user: User) -> list[Application]:
    if user.role != UserRole.employer:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Только для работодателей")
    result = await session.execute(
        select(Application)
        .join(Vacancy, Application.vacancy_id == Vacancy.id)
        .where(Vacancy.employer_id == user.id)
        .order_by(Application.id.desc())
    )
    return list(result.scalars())


async def update_status(
    session: AsyncSession, application_id: int, user: User, new_status: ApplicationStatus
) -> Application:
    application = await session.get(Application, application_id)
    if application is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Отклик не найден")
    vacancy = await session.get(Vacancy, application.vacancy_id)
    if vacancy is None or vacancy.employer_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Чужой отклик")
    allowed = _EMPLOYER_TRANSITIONS.get(application.status, set())
    if new_status not in allowed:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Недопустимый переход статуса")
    now = datetime.now(UTC)
    application.status = new_status
    application.timeline = [
        *application.timeline,
        _timeline_entry(now, new_status, user.id),
    ]
    await session.commit()
    await session.refresh(application)
    return application


async def withdraw(session: AsyncSession, application_id: int, user: User) -> Application:
    application = await session.get(Application, application_id)
    if application is None or application.student_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Отклик не найден")
    if application.status in (ApplicationStatus.accepted, ApplicationStatus.rejected):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Отклик уже закрыт")
    now = datetime.now(UTC)
    application.status = ApplicationStatus.withdrawn
    application.timeline = [
        *application.timeline,
        _timeline_entry(now, ApplicationStatus.withdrawn, user.id),
    ]
    await session.commit()
    await session.refresh(application)
    return application
