"""CRUD профилей студента и работодателя + финализация онбординга."""

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.employer_profile import EmployerProfile
from app.models.student_profile import StudentProfile
from app.models.university import University
from app.models.user import User, UserRole
from app.schemas.profile import (
    EmployerProfilePayload,
    OnboardingComplete,
    StudentProfilePayload,
)


async def get_student(session: AsyncSession, user_id: int) -> StudentProfile | None:
    result = await session.execute(
        select(StudentProfile).where(StudentProfile.user_id == user_id)
    )
    return result.scalar_one_or_none()


async def get_employer(session: AsyncSession, user_id: int) -> EmployerProfile | None:
    result = await session.execute(
        select(EmployerProfile).where(EmployerProfile.user_id == user_id)
    )
    return result.scalar_one_or_none()


async def upsert_student(
    session: AsyncSession, user: User, data: StudentProfilePayload
) -> StudentProfile:
    if user.role != UserRole.student:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Только для студентов")
    profile = await get_student(session, user.id)
    payload = data.model_dump()
    if profile is None:
        profile = StudentProfile(user_id=user.id, **payload)
        session.add(profile)
    else:
        for key, value in payload.items():
            setattr(profile, key, value)
    await session.commit()
    await session.refresh(profile)
    return profile


async def upsert_employer(
    session: AsyncSession, user: User, data: EmployerProfilePayload
) -> EmployerProfile:
    if user.role != UserRole.employer:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Только для работодателей")
    profile = await get_employer(session, user.id)
    payload = data.model_dump()
    if profile is None:
        profile = EmployerProfile(user_id=user.id, **payload)
        session.add(profile)
    else:
        for key, value in payload.items():
            setattr(profile, key, value)
    await session.commit()
    await session.refresh(profile)
    return profile


async def complete_onboarding(
    session: AsyncSession, user: User, data: OnboardingComplete
) -> User:
    if data.university_slug:
        result = await session.execute(
            select(University).where(University.slug == data.university_slug)
        )
        university = result.scalar_one_or_none()
        if university is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Вуз не найден")
        user.university_id = university.id
    if user.role == UserRole.student and await get_student(session, user.id) is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Заполните профиль студента")
    if user.role == UserRole.employer and await get_employer(session, user.id) is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Заполните профиль компании")
    user.onboarding_completed = True
    await session.commit()
    await session.refresh(user)
    return user
