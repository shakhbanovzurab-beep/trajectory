"""Construction onboarding API: per-step save endpoints + catalogue feed.

Step routing is centralised: one POST endpoint per step type, each takes the
matching Pydantic schema and dispatches to a service-layer applier. Slug
validation lives in the service so the router stays thin.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.catalogues.construction.bundle import all_catalogues
from app.database import get_db
from app.models.user import User
from app.schemas.construction import (
    EmployerProfileOut, EmployerStep1Identity, EmployerStep2Contacts,
    INNSuggestion, StudentProfileOut,
    StudentStep1Contacts, StudentStep2Education, StudentStep3CareerGoals,
    StudentStep4ToolMatrix, StudentStep5SpecializedSkills, StudentStep6Portfolio,
    StudentStep7Conditions, StudentStep8Notifications,
)
from app.services import construction_profile_service as svc
from app.services import inn_lookup_service
from app.services.auth_service import get_current_user


router = APIRouter(prefix="/onboarding/construction", tags=["onboarding-construction"])


# ─── Catalogues feed ──────────────────────────────────────────────


@router.get("/catalogues")
async def get_catalogues() -> dict[str, Any]:
    return all_catalogues()


# ─── INN lookup (DaData) ──────────────────────────────────────────


@router.get("/employer/inn-suggest")
async def inn_suggest(q: str) -> list[INNSuggestion]:
    items = await inn_lookup_service.suggest_party(q)
    return [INNSuggestion(**it) for it in items]


@router.get("/employer/inn-lookup")
async def inn_lookup(inn: str) -> INNSuggestion | None:
    item = await inn_lookup_service.lookup_by_inn(inn)
    return INNSuggestion(**item) if item else None


# ─── Student steps ────────────────────────────────────────────────


@router.post("/student/step1", response_model=StudentProfileOut)
async def student_step1(
    payload: StudentStep1Contacts,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    profile = await svc.get_or_create_student(db, user.id)
    svc.apply_student_step1(user, payload.model_dump(), _client_ip(request))
    svc.mark_step_complete(profile, "step1")
    await db.commit()
    return _student_out(profile)


@router.post("/student/step2", response_model=StudentProfileOut)
async def student_step2(
    payload: StudentStep2Education,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    profile = await svc.get_or_create_student(db, user.id)
    svc.apply_student_step2(user, payload.model_dump())
    svc.mark_step_complete(profile, "step2")
    await db.commit()
    return _student_out(profile)


@router.post("/student/step3", response_model=StudentProfileOut)
async def student_step3(
    payload: StudentStep3CareerGoals,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    return await _save_student(db, user.id, payload, svc.apply_student_step3, "step3")


@router.post("/student/step4", response_model=StudentProfileOut)
async def student_step4(
    payload: StudentStep4ToolMatrix,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    return await _save_student(db, user.id, payload, svc.apply_student_step4, "step4")


@router.post("/student/step5", response_model=StudentProfileOut)
async def student_step5(
    payload: StudentStep5SpecializedSkills,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    return await _save_student(db, user.id, payload, svc.apply_student_step5, "step5")


@router.post("/student/step6", response_model=StudentProfileOut)
async def student_step6(
    payload: StudentStep6Portfolio,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    return await _save_student(db, user.id, payload, svc.apply_student_step6, "step6")


@router.post("/student/step7", response_model=StudentProfileOut)
async def student_step7(
    payload: StudentStep7Conditions,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    profile = await svc.get_or_create_student(db, user.id)
    svc.apply_student_step7(profile, payload.model_dump())
    svc.mark_step_complete(profile, "step7")
    user.onboarding = {**(user.onboarding or {}), "completed": True, "domain": "construction"}
    await db.commit()
    return _student_out(profile)


@router.post("/student/step8", response_model=StudentProfileOut)
async def student_step8(
    payload: StudentStep8Notifications,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    profile = await svc.get_or_create_student(db, user.id)
    svc.apply_student_step8(profile, payload.model_dump())
    svc.mark_step_complete(profile, "step8")
    user.onboarding = {**(user.onboarding or {}), "completed": True, "domain": "construction"}
    await db.commit()
    return _student_out(profile)


@router.get("/student/profile", response_model=StudentProfileOut)
async def get_student_profile(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    profile = await svc.get_or_create_student(db, user.id)
    await db.commit()
    return _student_out(profile)


# ─── Employer steps ───────────────────────────────────────────────


@router.post("/employer/step1", response_model=EmployerProfileOut)
async def employer_step1(
    payload: EmployerStep1Identity,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    if not user.is_employer:
        raise HTTPException(status_code=403, detail="Not an employer account")
    profile = await svc.get_or_create_employer(db, user.id)
    svc.apply_employer_step1(profile, payload.model_dump())
    await _maybe_attach_dadata(profile, payload.inn)
    svc.mark_step_complete(profile, "step1")
    await db.commit()
    return _employer_out(profile)


@router.post("/employer/step2", response_model=EmployerProfileOut)
async def employer_step2(
    payload: EmployerStep2Contacts,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    if not user.is_employer:
        raise HTTPException(status_code=403, detail="Not an employer account")
    profile = await svc.get_or_create_employer(db, user.id)
    svc.apply_employer_step2(profile, payload.model_dump())
    svc.mark_step_complete(profile, "step2")
    user.onboarding = {**(user.onboarding or {}), "completed": True, "domain": "construction"}
    await db.commit()
    return _employer_out(profile)


@router.get("/employer/profile", response_model=EmployerProfileOut)
async def get_employer_profile(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    if not user.is_employer:
        raise HTTPException(status_code=403, detail="Not an employer account")
    profile = await svc.get_or_create_employer(db, user.id)
    await db.commit()
    return _employer_out(profile)


# ─── Internal helpers ─────────────────────────────────────────────


async def _save_student(db, user_id, payload, applier, step_name):
    profile = await svc.get_or_create_student(db, user_id)
    applier(profile, payload.model_dump())
    svc.mark_step_complete(profile, step_name)
    await db.commit()
    return _student_out(profile)


async def _maybe_attach_dadata(profile, inn: str) -> None:
    record = await inn_lookup_service.lookup_by_inn(inn)
    if record:
        svc.attach_dadata(profile, record)


def _client_ip(request: Request) -> str | None:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else None


def _student_out(p) -> dict:
    return {
        "user_id": p.user_id,
        "target_roles": p.target_roles or [],
        "documentation_sections": p.documentation_sections or [],
        "object_types": p.object_types or [],
        "tool_levels": p.tool_levels or {},
        "specialized_skills": p.specialized_skills or [],
        "normative_docs": p.normative_docs or [],
        "completed_steps": p.completed_steps or [],
        "updated_at": p.updated_at,
    }


def _employer_out(p) -> dict:
    return {
        "user_id": p.user_id,
        "inn": p.inn,
        "legal_name": p.legal_name,
        "brand_name": p.brand_name,
        "company_size": p.company_size,
        "cities": p.cities or [],
        "company_type": p.company_type or [],
        "completed_steps": p.completed_steps or [],
        "updated_at": p.updated_at,
    }
