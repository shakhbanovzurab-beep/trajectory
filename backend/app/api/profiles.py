"""Эндпоинты профилей и онбординга."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models.user import User
from app.schemas.auth import UserPublic
from app.schemas.profile import (
    EmployerProfilePayload,
    EmployerProfilePublic,
    OnboardingComplete,
    StudentProfilePayload,
    StudentProfilePublic,
    UniversityPublic,
)
from app.services import profile_service
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/api", tags=["profiles"])


@router.get("/universities", response_model=list[UniversityPublic])
async def list_universities(session: AsyncSession = Depends(get_session)):
    from app.models.university import University

    result = await session.execute(select(University).order_by(University.name))
    return list(result.scalars())


@router.get("/me/student", response_model=StudentProfilePublic | None)
async def get_my_student(
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
):
    return await profile_service.get_student(session, current.id)


@router.put("/me/student", response_model=StudentProfilePublic)
async def put_my_student(
    data: StudentProfilePayload,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
):
    return await profile_service.upsert_student(session, current, data)


@router.get("/me/employer", response_model=EmployerProfilePublic | None)
async def get_my_employer(
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
):
    return await profile_service.get_employer(session, current.id)


@router.put("/me/employer", response_model=EmployerProfilePublic)
async def put_my_employer(
    data: EmployerProfilePayload,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
):
    return await profile_service.upsert_employer(session, current, data)


@router.post("/me/onboarding/complete", response_model=UserPublic)
async def complete_onboarding(
    data: OnboardingComplete,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
):
    if current.onboarding_completed:
        raise HTTPException(status.HTTP_409_CONFLICT, "Онбординг уже пройден")
    return await profile_service.complete_onboarding(session, current, data)
