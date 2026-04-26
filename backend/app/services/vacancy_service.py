"""CRUD вакансий: employer владеет своими, студент видит published в своём вузе."""

from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User, UserRole
from app.models.vacancy import Vacancy, VacancyStatus, VacancyVisibility
from app.schemas.vacancy import VacancyPayload


def _own_university_filter(university_id: int | None):
    """own_university доступна только если у вакансии и у юзера один и тот же
    непустой university_id. NULL ↔ NULL не совпадают (общий «no-tenant»
    bucket — атаку отрезаем)."""
    if university_id is None:
        return None
    return and_(
        Vacancy.visibility == VacancyVisibility.own_university,
        Vacancy.university_id == university_id,
    )


def _ensure_employer(user: User) -> None:
    if user.role != UserRole.employer:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Только для работодателей")


async def _own_vacancy(session: AsyncSession, vacancy_id: int, user: User) -> Vacancy:
    _ensure_employer(user)
    vacancy = await session.get(Vacancy, vacancy_id)
    if vacancy is None or vacancy.employer_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Вакансия не найдена")
    return vacancy


_DEFAULT_FEED_LIMIT = 50
_MAX_FEED_LIMIT = 200


def _clamp_limit(limit: int | None) -> int:
    if limit is None:
        return _DEFAULT_FEED_LIMIT
    return max(1, min(limit, _MAX_FEED_LIMIT))


async def list_for_employer(
    session: AsyncSession, user: User, limit: int | None = None
) -> list[Vacancy]:
    _ensure_employer(user)
    result = await session.execute(
        select(Vacancy)
        .where(Vacancy.employer_id == user.id)
        .order_by(Vacancy.id.desc())
        .limit(_clamp_limit(limit))
    )
    return list(result.scalars())


async def list_for_student(
    session: AsyncSession,
    user: User,
    search: str | None = None,
    limit: int | None = None,
) -> list[Vacancy]:
    if user.role != UserRole.student:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Только для студентов")
    visibility_clauses = [
        Vacancy.visibility == VacancyVisibility.public,
        Vacancy.visibility == VacancyVisibility.cross_university,
    ]
    own_filter = _own_university_filter(user.university_id)
    if own_filter is not None:
        visibility_clauses.append(own_filter)
    query = (
        select(Vacancy)
        .where(Vacancy.status == VacancyStatus.published)
        .where(or_(*visibility_clauses))
    )
    if search:
        like = f"%{search.lower()}%"
        query = query.where(Vacancy.title.ilike(like))
    query = query.order_by(
        Vacancy.published_at.desc().nullslast(), Vacancy.id.desc()
    ).limit(_clamp_limit(limit))
    result = await session.execute(query)
    return list(result.scalars())


async def get_visible(session: AsyncSession, vacancy_id: int, user: User) -> Vacancy:
    vacancy = await session.get(Vacancy, vacancy_id)
    if vacancy is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Вакансия не найдена")
    if vacancy.employer_id == user.id:
        return vacancy
    if vacancy.status != VacancyStatus.published:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Вакансия не найдена")
    if vacancy.visibility == VacancyVisibility.own_university:
        # NULL ↔ NULL не считается совпадением: иначе вакансия без вуза стала бы
        # доступна студентам без вуза (общий «no-tenant» пул).
        if (
            vacancy.university_id is None
            or user.university_id is None
            or vacancy.university_id != user.university_id
        ):
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Вакансия не найдена")
    return vacancy


async def create(session: AsyncSession, user: User, data: VacancyPayload) -> Vacancy:
    _ensure_employer(user)
    vacancy = Vacancy(
        employer_id=user.id,
        university_id=user.university_id,
        **data.model_dump(),
    )
    session.add(vacancy)
    await session.commit()
    await session.refresh(vacancy)
    return vacancy


async def update(
    session: AsyncSession, vacancy_id: int, user: User, data: VacancyPayload
) -> Vacancy:
    vacancy = await _own_vacancy(session, vacancy_id, user)
    for key, value in data.model_dump().items():
        setattr(vacancy, key, value)
    await session.commit()
    await session.refresh(vacancy)
    return vacancy


async def delete(session: AsyncSession, vacancy_id: int, user: User) -> None:
    vacancy = await _own_vacancy(session, vacancy_id, user)
    await session.delete(vacancy)
    await session.commit()


async def publish(session: AsyncSession, vacancy_id: int, user: User) -> Vacancy:
    vacancy = await _own_vacancy(session, vacancy_id, user)
    if (
        vacancy.visibility == VacancyVisibility.own_university
        and vacancy.university_id is None
    ):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Привяжите профиль работодателя к вузу, чтобы публиковать в режиме «Мой вуз»",
        )
    if vacancy.status == VacancyStatus.published:
        return vacancy
    vacancy.status = VacancyStatus.published
    vacancy.published_at = datetime.now(UTC)
    await session.commit()
    await session.refresh(vacancy)
    return vacancy


async def close(session: AsyncSession, vacancy_id: int, user: User) -> Vacancy:
    vacancy = await _own_vacancy(session, vacancy_id, user)
    vacancy.status = VacancyStatus.closed
    await session.commit()
    await session.refresh(vacancy)
    return vacancy
