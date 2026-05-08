"""Bidirectional reviews after an internship completes."""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.internship import InternshipAgreement, InternshipReview
from app.models.user import User


async def create(
    db: AsyncSession,
    ag: InternshipAgreement,
    actor: User,
    *,
    score: int,
    comment: str | None,
    skill_assessment: dict | None,
) -> InternshipReview:
    if ag.status != "completed":
        raise HTTPException(409, "Отзыв можно оставить только после завершения стажировки")
    if score < 1 or score > 5:
        raise HTTPException(400, "Оценка должна быть от 1 до 5")
    rater_role = _role_for_actor(ag, actor)
    ratee_id = ag.company_user_id if rater_role == "student" else ag.student_id
    if rater_role != "company":
        skill_assessment = None
    duplicate = await _existing(db, ag.id, actor.id)
    if duplicate is not None:
        raise HTTPException(409, "Отзыв уже оставлен")
    review = InternshipReview(
        agreement_id=ag.id,
        rater_id=actor.id,
        ratee_id=ratee_id,
        rater_role=rater_role,
        score=score,
        comment=comment,
        skill_assessment=skill_assessment,
    )
    db.add(review)
    await db.flush()
    return review


async def list_for_company(
    db: AsyncSession, *, company_user_id: str, limit: int = 50,
) -> list[InternshipReview]:
    rows = await db.execute(
        select(InternshipReview).where(
            InternshipReview.ratee_id == company_user_id,
            InternshipReview.rater_role == "student",
        ).order_by(InternshipReview.created_at.desc()).limit(limit)
    )
    return list(rows.scalars())


async def avg_score_for_company(db: AsyncSession, company_user_id: str) -> float | None:
    rows = await db.execute(
        select(func.avg(InternshipReview.score)).where(
            InternshipReview.ratee_id == company_user_id,
            InternshipReview.rater_role == "student",
        )
    )
    result = rows.scalar_one_or_none()
    return float(result) if result is not None else None


async def get_company_review_for_student(
    db: AsyncSession, agreement_id: str,
) -> InternshipReview | None:
    rows = await db.execute(
        select(InternshipReview).where(
            InternshipReview.agreement_id == agreement_id,
            InternshipReview.rater_role == "company",
        )
    )
    return rows.scalar_one_or_none()


def _role_for_actor(ag: InternshipAgreement, actor: User) -> str:
    if actor.id == ag.student_id:
        return "student"
    if actor.id == ag.company_user_id:
        return "company"
    raise HTTPException(403, "Только участник стажировки может оставить отзыв")


async def _existing(
    db: AsyncSession, agreement_id: str, rater_id: str,
) -> InternshipReview | None:
    rows = await db.execute(
        select(InternshipReview).where(
            InternshipReview.agreement_id == agreement_id,
            InternshipReview.rater_id == rater_id,
        )
    )
    return rows.scalar_one_or_none()
