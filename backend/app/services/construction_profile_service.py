"""Construction onboarding profile orchestration.

Each step has a tiny apply-function that mutates the profile row; the dispatcher
picks the right one by step name. Slug validation is centralised here so the
caller only handles HTTP concerns.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.catalogues.construction import documentation_sections
from app.catalogues.construction import enums
from app.catalogues.construction import normative_docs
from app.catalogues.construction import programs
from app.catalogues.construction import roles
from app.catalogues.construction import specialized_skills
from app.catalogues.construction import tools
from app.models.construction_employer_profile import ConstructionEmployerProfile
from app.models.construction_student_profile import ConstructionStudentProfile
from app.models.user import User


# ─── Validation helpers ─────────────────────────────────────────────


def _filter_known(values: list[str], validator) -> list[str]:
    return [v for v in (values or []) if validator(v)]


def _filter_enum(values: list[str], items) -> list[str]:
    return [v for v in (values or []) if enums.is_valid_slug(items, v)]


def _valid_or_none(value, items) -> str | None:
    return value if value and enums.is_valid_slug(items, value) else None


def _filter_tool_levels(raw: dict[str, Any]) -> dict[str, int]:
    out: dict[str, int] = {}
    for slug, lvl in (raw or {}).items():
        try:
            level = int(lvl)
        except (TypeError, ValueError):
            continue
        if tools.is_valid_slug(slug) and tools.is_valid_level(level):
            out[slug] = level
    return out


# ─── Student profile loaders ────────────────────────────────────────


async def get_or_create_student(db: AsyncSession, user_id: str) -> ConstructionStudentProfile:
    res = await db.execute(
        select(ConstructionStudentProfile).where(
            ConstructionStudentProfile.user_id == user_id,
        )
    )
    profile = res.scalar_one_or_none()
    if profile is None:
        profile = ConstructionStudentProfile(user_id=user_id)
        db.add(profile)
        await db.flush()
    return profile


async def get_or_create_employer(db: AsyncSession, user_id: str) -> ConstructionEmployerProfile:
    res = await db.execute(
        select(ConstructionEmployerProfile).where(
            ConstructionEmployerProfile.user_id == user_id,
        )
    )
    profile = res.scalar_one_or_none()
    if profile is None:
        profile = ConstructionEmployerProfile(user_id=user_id, inn="")
        db.add(profile)
        await db.flush()
    return profile


# ─── Step appliers (student) ────────────────────────────────────────


def apply_student_step1(user: User, payload: dict, ip: str | None) -> None:
    user.name = payload["full_name"]
    user.email = payload["email"]
    user.phone = payload["phone"]
    user.telegram = payload.get("telegram")
    if payload.get("birth_date"):
        user.birth_date = _to_dt(payload["birth_date"])
    if payload.get("consent_data_processing"):
        user.consent_data_processing_at = datetime.now(timezone.utc)
        user.consent_data_processing_ip = ip


def apply_student_step2(user: User, payload: dict) -> None:
    user.university = payload["university"]
    user.course = payload["course"]
    user.onboarding_domain = "construction"
    onb = dict(user.onboarding or {})
    level = payload.get("education_level")
    if programs.is_valid_level(level or ""):
        onb["education_level"] = level
    direction = payload["direction_program"]
    if programs.is_valid_slug(direction):
        onb["direction_program"] = direction
    onb["is_graduate"] = bool(payload.get("is_graduate"))
    if payload.get("gpa") is not None:
        onb["gpa"] = payload["gpa"]
    user.onboarding = onb


def apply_student_step3(p: ConstructionStudentProfile, payload: dict) -> None:
    p.target_roles = _filter_known(payload.get("target_roles", []), roles.is_valid_slug)
    p.documentation_sections = _filter_known(
        payload.get("documentation_sections", []), documentation_sections.is_valid_slug,
    )
    p.object_types = _filter_enum(payload.get("object_types", []), enums.OBJECT_TYPES)
    p.practice_goal = _valid_or_none(payload.get("practice_goal"), enums.PRACTICE_GOALS)
    p.continue_after_practice = _valid_or_none(
        payload.get("continue_after_practice"), enums.CONTINUE_AFTER,
    )
    p.about_me = payload.get("about_me")


def apply_student_step4(p: ConstructionStudentProfile, payload: dict) -> None:
    p.tool_levels = _filter_tool_levels(payload.get("tool_levels", {}))


def apply_student_step5(p: ConstructionStudentProfile, payload: dict) -> None:
    p.specialized_skills = _filter_known(
        payload.get("specialized_skills", []), specialized_skills.is_valid_slug,
    )
    p.normative_docs = _filter_known(
        payload.get("normative_docs", []), normative_docs.is_valid_slug,
    )
    p.ai_tools = _filter_enum(payload.get("ai_tools", []), enums.AI_TOOLS)


def apply_student_step6(p: ConstructionStudentProfile, payload: dict) -> None:
    p.portfolio_refs = list(payload.get("portfolio_refs") or [])[:20]
    p.languages = list(payload.get("languages") or [])[:10]


def apply_student_step7(p: ConstructionStudentProfile, payload: dict) -> None:
    p.soft_skills = _filter_enum(payload.get("soft_skills", []), enums.SOFT_SKILLS)
    p.work_format = _filter_enum(payload.get("work_format", []), enums.WORK_FORMATS)
    p.weekly_load = payload.get("weekly_load")
    p.practice_start = _to_dt(payload.get("practice_start"))
    p.practice_end = _to_dt(payload.get("practice_end"))
    p.pay_expectation = payload.get("pay_expectation")
    p.pay_min = payload.get("pay_min")
    p.travel_ready = payload.get("travel_ready")
    p.own_laptop = payload.get("own_laptop")


def apply_student_step8(p: ConstructionStudentProfile, payload: dict) -> None:
    p.notification_channels = list(payload.get("notification_channels") or [])[:5]


# ─── Step appliers (employer) ───────────────────────────────────────


def apply_employer_step1(p: ConstructionEmployerProfile, payload: dict) -> None:
    p.inn = payload["inn"]
    p.legal_name = payload["legal_name"]
    p.brand_name = payload.get("brand_name")
    p.ogrn = payload.get("ogrn")
    p.legal_address = payload.get("legal_address")
    p.website = payload.get("website")
    p.company_size = payload.get("company_size")
    p.cities = list(payload.get("cities") or [])[:50]
    p.company_type = list(payload.get("company_type") or [])[:10]
    p.description = payload.get("description")


def apply_employer_step2(p: ConstructionEmployerProfile, payload: dict) -> None:
    p.hr_contact = dict(payload.get("hr_contact") or {})
    p.decision_maker_contact = dict(payload.get("decision_maker_contact") or {})
    p.decision_maker_role = payload.get("decision_maker_role")
    p.consent_university_verification = bool(payload.get("consent_university_verification"))


def attach_dadata(p: ConstructionEmployerProfile, dadata: dict | None) -> None:
    if dadata:
        p.dadata_response = dadata
        p.verified_at = datetime.utcnow()


# ─── Completion tracking ────────────────────────────────────────────


def mark_step_complete(profile, step_name: str) -> None:
    steps = list(profile.completed_steps or [])
    if step_name not in steps:
        steps.append(step_name)
        profile.completed_steps = steps


# ─── Misc helpers ──────────────────────────────────────────────────


def _to_dt(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value
    try:
        return datetime.fromisoformat(str(value))
    except ValueError:
        return None
