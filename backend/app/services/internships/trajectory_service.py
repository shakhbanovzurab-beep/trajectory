"""Education trajectory generation via DeepSeek.

Given a student's profile and the company's review (with skill assessment) the
service produces a structured learning plan: skills to develop, educational
steps, gaps and career directions. Persisted in `education_trajectories`.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any

from openai import AsyncOpenAI
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.construction_student_profile import ConstructionStudentProfile
from app.models.internship import (
    EducationTrajectory,
    InternshipAgreement,
    InternshipReview,
)
from app.models.user import User
from app.services import token_tracking_service as _tok

logger = logging.getLogger(__name__)

_MODEL = "deepseek-chat"
_FEATURE = "internship_trajectory"
_SYSTEM = (
    "Ты карьерный наставник студента строительной отрасли. По данным студента и "
    "характеристике компании-куратора стажировки сформируй индивидуальную "
    "образовательную траекторию. Отвечай ТОЛЬКО валидным JSON без пояснений."
)
_FALLBACK = {
    "skills_to_develop": [],
    "educational_steps": [],
    "skill_gaps": [],
    "career_directions": [],
}


def _client() -> AsyncOpenAI:
    return AsyncOpenAI(
        api_key=settings.deepseek_api_key,
        base_url=settings.deepseek_base_url,
    )


def _user_prompt(
    student: User,
    profile: ConstructionStudentProfile | None,
    company_review: InternshipReview | None,
    student_review_comment: str | None,
) -> str:
    sp = profile
    payload = {
        "student": {
            "name": student.name,
            "university": student.university,
            "course": student.course,
            "target_roles": getattr(sp, "target_roles", []) if sp else [],
            "tool_levels": getattr(sp, "tool_levels", {}) if sp else {},
            "specialized_skills": (
                getattr(sp, "specialized_skills", []) if sp else []
            ),
            "soft_skills": getattr(sp, "soft_skills", []) if sp else [],
            "documentation_sections": (
                getattr(sp, "documentation_sections", []) if sp else []
            ),
        },
        "company_review": {
            "score": company_review.score if company_review else None,
            "comment": company_review.comment if company_review else None,
            "skill_assessment": (
                company_review.skill_assessment if company_review else None
            ),
        },
        "student_feedback": student_review_comment,
    }
    schema_hint = (
        '{"skills_to_develop":[{"name":"","why":"","priority":"high|medium|low"}],'
        '"educational_steps":[{"title":"","description":"","est_hours":0,"resources":[]}],'
        '"skill_gaps":[{"name":"","severity":"high|medium|low"}],'
        '"career_directions":[{"title":"","rationale":""}]}'
    )
    return (
        "Сформируй персональную траекторию на основании данных:\n"
        f"{json.dumps(payload, ensure_ascii=False)}\n\n"
        f"Структура JSON ровно такая: {schema_hint}"
    )


def _parse_json(raw: str) -> dict[str, Any]:
    raw = raw.strip()
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", raw, re.DOTALL)
        if match:
            try:
                return json.loads(match.group())
            except json.JSONDecodeError:
                return dict(_FALLBACK)
    return dict(_FALLBACK)


async def generate(
    db: AsyncSession, ag: InternshipAgreement,
) -> EducationTrajectory:
    student = await db.get(User, ag.student_id)
    if student is None:
        raise ValueError(f"Student {ag.student_id} not found")
    profile = await db.get(ConstructionStudentProfile, ag.student_id)
    company_review = await _company_review(db, ag.id)
    student_comment = await _student_review_comment(db, ag.id)
    prompt = _user_prompt(student, profile, company_review, student_comment)
    record = EducationTrajectory(
        student_id=student.id,
        agreement_id=ag.id,
        model=_MODEL,
        payload=dict(_FALLBACK),
        status="generated",
    )
    try:
        resp = await _client().chat.completions.create(
            model=_MODEL,
            messages=[
                {"role": "system", "content": _SYSTEM},
                {"role": "user", "content": prompt},
            ],
            temperature=0.3,
            max_tokens=2000,
            response_format={"type": "json_object"},
        )
        content = resp.choices[0].message.content or ""
        record.payload = _parse_json(content)
        record.raw_response = content
        if resp.usage:
            await _tok.record(
                _MODEL, _FEATURE,
                resp.usage.prompt_tokens, resp.usage.completion_tokens,
            )
    except Exception as exc:  # noqa: BLE001 — DeepSeek client surfaces many error types
        logger.error("Trajectory generation failed for ag=%s: %s", ag.id, exc)
        record.status = "failed"
        record.error = str(exc)[:500]
    db.add(record)
    await db.flush()
    return record


async def list_for_student(
    db: AsyncSession, student_id: str, limit: int = 20,
) -> list[EducationTrajectory]:
    rows = await db.execute(
        select(EducationTrajectory).where(
            EducationTrajectory.student_id == student_id,
        ).order_by(EducationTrajectory.generated_at.desc()).limit(limit)
    )
    return list(rows.scalars())


async def latest_for_student(
    db: AsyncSession, student_id: str,
) -> EducationTrajectory | None:
    rows = await db.execute(
        select(EducationTrajectory).where(
            EducationTrajectory.student_id == student_id,
        ).order_by(EducationTrajectory.generated_at.desc()).limit(1)
    )
    return rows.scalar_one_or_none()


async def _company_review(
    db: AsyncSession, agreement_id: str,
) -> InternshipReview | None:
    rows = await db.execute(
        select(InternshipReview).where(
            InternshipReview.agreement_id == agreement_id,
            InternshipReview.rater_role == "company",
        )
    )
    return rows.scalar_one_or_none()


async def _student_review_comment(
    db: AsyncSession, agreement_id: str,
) -> str | None:
    rows = await db.execute(
        select(InternshipReview.comment).where(
            InternshipReview.agreement_id == agreement_id,
            InternshipReview.rater_role == "student",
        )
    )
    value = rows.scalar_one_or_none()
    return str(value) if value else None
