"""Symmetric matching between students and companies.

`compute_match_score` is a single function called from both directions, so the
score for a (student, company) pair is identical regardless of who initiated
the lookup. Persisted in `internship_match_scores`; readers ORDER BY score.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.construction_employer_profile import ConstructionEmployerProfile
from app.models.construction_student_profile import ConstructionStudentProfile
from app.models.internship import InternshipMatchScore
from app.models.user import User
from app.services.recommendation import construction_signals as cs

logger = logging.getLogger(__name__)


@dataclass
class CompanyRequirements:
    """Optional explicit requirements; defaults yield neutral signal scores."""

    min_pay: int | None = None
    required_tools: list[dict] | None = None
    target_directions: list[str] | None = None
    object_types: list[str] | None = None
    doc_sections: list[str] | None = None
    work_formats: list[str] | None = None
    target_courses: list[int] | None = None
    extras: dict = field(default_factory=dict)

_W_TOOLS = 0.25
_W_DIRECTION = 0.20
_W_OBJECTS = 0.15
_W_DOCS = 0.10
_W_FORMAT = 0.10
_W_PAY = 0.10
_W_COURSE = 0.05
_W_EMBED = 0.05


def compute_match_score(
    student: User,
    student_profile: ConstructionStudentProfile | None,
    company: User,
    company_profile: ConstructionEmployerProfile | None,
    requirements: CompanyRequirements | None = None,
) -> tuple[float, dict]:
    """Compute symmetric (student, company) match. Returns (score 0..1, features)."""
    req = requirements or CompanyRequirements()
    sp = student_profile
    cp = company_profile
    tool_sc = cs.tool_overlap_score(sp.tool_levels if sp else {}, req.required_tools)
    dir_sc = cs.direction_match(
        sp.target_roles if sp else [],
        (req.target_directions[0] if req.target_directions else ""),
    )
    obj_sc = cs.object_type_overlap(
        sp.object_types if sp else [], req.object_types,
    )
    doc_sc = cs.documentation_section_match(
        sp.documentation_sections if sp else [], req.doc_sections,
    )
    fmt_sc = cs.work_format_match(
        sp.work_format if sp else [], req.work_formats,
    )
    pay_sc = _pay_fit(sp.pay_min if sp else None, req.min_pay)
    course_sc = cs.course_match(req.target_courses, student.course)
    embed_sc = _embedding_cosine(student, company)
    raw = (
        tool_sc * _W_TOOLS
        + dir_sc * _W_DIRECTION
        + obj_sc * _W_OBJECTS
        + doc_sc * _W_DOCS
        + fmt_sc * _W_FORMAT
        + pay_sc * _W_PAY
        + course_sc * _W_COURSE
        + embed_sc * _W_EMBED
    )
    features = {
        "tool": round(tool_sc, 3),
        "direction": round(dir_sc, 3),
        "object_type": round(obj_sc, 3),
        "doc_section": round(doc_sc, 3),
        "work_format": round(fmt_sc, 3),
        "pay": round(pay_sc, 3),
        "course": round(course_sc, 3),
        "embedding": round(embed_sc, 3),
    }
    score = max(0.0, min(1.0, raw))
    _ = cp  # company profile fields consumed via injected requirements
    return score, features


def _pay_fit(student_min: int | None, company_offered: int | None) -> float:
    if student_min is None or company_offered is None:
        return 0.5
    if company_offered >= student_min:
        return 1.0
    if student_min == 0:
        return 0.5
    return max(0.0, company_offered / student_min)


def _embedding_cosine(student: User, company: User) -> float:
    sv = getattr(student, "embedding", None)
    cv = getattr(company, "embedding", None)
    if sv is None or cv is None:
        return 0.5
    try:
        dot = sum(float(a) * float(b) for a, b in zip(sv, cv))
        na = sum(float(a) * float(a) for a in sv) ** 0.5
        nb = sum(float(b) * float(b) for b in cv) ** 0.5
        if na == 0 or nb == 0:
            return 0.5
        cos = dot / (na * nb)
        return max(0.0, min(1.0, (cos + 1.0) / 2.0))
    except (TypeError, ValueError):
        return 0.5


async def upsert_score(
    db: AsyncSession,
    *,
    period_id: str,
    student_id: str,
    company_user_id: str,
    score: float,
    features: dict,
) -> None:
    stmt = pg_insert(InternshipMatchScore).values(
        period_id=period_id,
        student_id=student_id,
        company_user_id=company_user_id,
        score=score,
        features=features,
        computed_at=datetime.now(timezone.utc),
    ).on_conflict_do_update(
        constraint="uq_internship_match_triple",
        set_={
            "score": score,
            "features": features,
            "computed_at": datetime.now(timezone.utc),
        },
    )
    await db.execute(stmt)


async def list_companies_for_student(
    db: AsyncSession, *, period_id: str, student_id: str, limit: int = 200,
) -> list[InternshipMatchScore]:
    rows = await db.execute(
        select(InternshipMatchScore).where(
            InternshipMatchScore.period_id == period_id,
            InternshipMatchScore.student_id == student_id,
        ).order_by(InternshipMatchScore.score.desc()).limit(limit)
    )
    return list(rows.scalars())


async def list_students_for_company(
    db: AsyncSession, *, period_id: str, company_user_id: str, limit: int = 200,
) -> list[InternshipMatchScore]:
    rows = await db.execute(
        select(InternshipMatchScore).where(
            InternshipMatchScore.period_id == period_id,
            InternshipMatchScore.company_user_id == company_user_id,
        ).order_by(InternshipMatchScore.score.desc()).limit(limit)
    )
    return list(rows.scalars())


async def recompute_for_user_pair(
    db: AsyncSession, *, period_id: str, student_id: str, company_user_id: str,
) -> tuple[float, dict]:
    student = await db.get(User, student_id)
    company = await db.get(User, company_user_id)
    if student is None or company is None:
        return 0.0, {}
    student_profile = await db.get(ConstructionStudentProfile, student_id)
    company_profile = await db.get(ConstructionEmployerProfile, company_user_id)
    score, features = compute_match_score(
        student, student_profile, company, company_profile,
    )
    await upsert_score(
        db,
        period_id=period_id,
        student_id=student_id,
        company_user_id=company_user_id,
        score=score,
        features=features,
    )
    return score, features


async def recompute_period(db: AsyncSession, *, period_id: str) -> int:
    """Recompute scores for all (active student, employer) pairs."""
    students = await _active_students(db)
    companies = await _active_companies(db)
    count = 0
    for student in students:
        sp = await db.get(ConstructionStudentProfile, student.id)
        for company in companies:
            cp = await db.get(ConstructionEmployerProfile, company.id)
            score, features = compute_match_score(student, sp, company, cp)
            await upsert_score(
                db,
                period_id=period_id,
                student_id=student.id,
                company_user_id=company.id,
                score=score,
                features=features,
            )
            count += 1
    return count


async def _active_students(db: AsyncSession) -> list[User]:
    rows = await db.execute(
        select(User).where(
            User.is_employer.is_(False),
            User.is_admin.is_(False),
            User.is_blocked.is_(False),
            User.id.notlike("bot:%"),
            ~User.email.endswith("@system.local"),
        )
    )
    return list(rows.scalars())


async def _active_companies(db: AsyncSession) -> list[User]:
    rows = await db.execute(
        select(User).where(
            User.is_employer.is_(True),
            User.is_blocked.is_(False),
            User.id.notlike("bot:%"),
            ~User.email.endswith("@system.local"),
        )
    )
    return list(rows.scalars())
