import asyncio
import logging

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.models.company_review import CompanyReview
from app.services.auth_service import get_current_user
from app.services.company_review_service import (
    extract_companies_from_resume,
    generate_survey_questions,
    validate_answers,
    normalize_company,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/company-reviews", tags=["company-reviews"])


# ── Schemas ──────────────────────────────────────────────


class GenerateQuestionsRequest(BaseModel):
    company_name: str
    job_title: str


class SubmitReviewRequest(BaseModel):
    company_name: str
    job_title: str
    answers: list[dict]  # [{question: str, answer: str}]


# ── Endpoints ────────────────────────────────────────────


@router.get("/my-companies")
async def get_my_companies(
    user: User = Depends(get_current_user),
):
    """Extract companies from user resume for the survey."""
    if not user.resume_text:
        return {"companies": [], "hint": "Загрузите резюме в профиле, чтобы пройти опрос"}

    companies = await extract_companies_from_resume(user.resume_text)
    return {"companies": companies}


@router.post("/generate-questions")
async def get_questions(
    body: GenerateQuestionsRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Generate AI survey questions for a specific company and role."""
    # Check if user already reviewed this company
    existing = await db.execute(
        select(CompanyReview).where(
            CompanyReview.user_id == user.id,
            CompanyReview.company_name_normalized == normalize_company(body.company_name),
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(400, "Вы уже оставили отзыв об этой компании")

    questions = await generate_survey_questions(body.company_name, body.job_title)
    if not questions:
        raise HTTPException(500, "Не удалось сгенерировать вопросы")
    return {"questions": questions}


@router.post("/submit")
async def submit_review(
    body: SubmitReviewRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Submit survey answers with AI validation."""
    if not body.answers:
        raise HTTPException(400, "Ответьте хотя бы на один вопрос")

    # Check duplicate
    normalized = normalize_company(body.company_name)
    existing = await db.execute(
        select(CompanyReview).where(
            CompanyReview.user_id == user.id,
            CompanyReview.company_name_normalized == normalized,
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(400, "Вы уже оставили отзыв об этой компании")

    # Validate via AI
    validation = await validate_answers(body.company_name, body.job_title, body.answers)

    # Enrich answers with per-question scores
    enriched = []
    per_q = validation.get("per_question", [])
    for i, qa in enumerate(body.answers):
        entry = {
            "question": qa["question"],
            "answer": qa["answer"],
            "score": per_q[i]["score"] if i < len(per_q) else 50,
            "flag": per_q[i].get("flag", "ok") if i < len(per_q) else "ok",
        }
        enriched.append(entry)

    review = CompanyReview(
        user_id=user.id,
        company_name=body.company_name.strip(),
        company_name_normalized=normalized,
        job_title=body.job_title.strip(),
        answers=enriched,
        metrics=validation.get("metrics", {}),
        quality_score=validation["quality_score"],
        is_valid=validation["is_valid"],
    )
    from app.services import event_tracking_service as _evt
    db.add(review)
    await db.commit()
    await db.refresh(review)
    asyncio.create_task(_evt.track("review_submit", user_id=user.id, event_data={"company": body.company_name}))
    return {
        "id": review.id,
        "quality_score": review.quality_score,
        "is_valid": review.is_valid,
    }


@router.get("/my-reviews")
async def get_my_reviews(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get user's own reviews."""
    result = await db.execute(
        select(CompanyReview).where(CompanyReview.user_id == user.id).order_by(CompanyReview.created_at.desc())
    )
    reviews = result.scalars().all()
    return [
        {
            "id": r.id,
            "company_name": r.company_name,
            "job_title": r.job_title,
            "quality_score": r.quality_score,
            "is_valid": r.is_valid,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in reviews
    ]


@router.get("/has-access")
async def check_access(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Check if user has submitted at least one valid review (gate for analytics)."""
    result = await db.execute(
        select(func.count())
        .select_from(CompanyReview)
        .where(
            CompanyReview.user_id == user.id,
            CompanyReview.is_valid == True,
        )
    )
    count = result.scalar() or 0
    return {"has_access": count > 0, "review_count": count}


def _avg_values(vals: list) -> float | None:
    nums = [v for v in vals if v is not None]
    return round(sum(nums) / len(nums), 1) if nums else None


def _build_salary_entry(comp_name: str, reviews: list) -> dict | None:
    salaries = [r.metrics.get("salary") for r in reviews if r.metrics and r.metrics.get("salary")]
    if not salaries:
        return None
    bonuses = [r.metrics.get("bonus") for r in reviews if r.metrics and r.metrics.get("bonus")]
    return {
        "company": comp_name,
        "avg_salary": round(sum(salaries) / len(salaries)),
        "min_salary": min(salaries),
        "max_salary": max(salaries),
        "avg_bonus": round(sum(bonuses) / len(bonuses)) if bonuses else None,
        "count": len(salaries),
    }


def _build_rating_entry(comp_name: str, reviews: list) -> dict | None:
    metrics_reviews = [r for r in reviews if r.metrics]
    satisfaction = _avg_values([r.metrics.get("satisfaction") for r in metrics_reviews])
    culture = _avg_values([r.metrics.get("culture") for r in metrics_reviews])
    growth = _avg_values([r.metrics.get("growth") for r in metrics_reviews])
    wlb = _avg_values([r.metrics.get("work_life_balance") for r in metrics_reviews])
    if not any([satisfaction, culture, growth, wlb]):
        return None
    return {
        "company": comp_name,
        "satisfaction": satisfaction,
        "culture": culture,
        "growth": growth,
        "work_life_balance": wlb,
        "reviews": len(reviews),
    }


def _build_company_detail(company: str, all_reviews: list) -> dict | None:
    norm = normalize_company(company)
    comp_reviews = [r for r in all_reviews if r.company_name_normalized == norm]
    question_map: dict[str, list] = {}
    job_titles: set[str] = set()
    metrics_list: list[dict] = []
    for r in comp_reviews:
        job_titles.add(r.job_title)
        if r.metrics:
            metrics_list.append({**r.metrics, "job_title": r.job_title})
        for qa in r.answers or []:
            q = qa.get("question", "")
            question_map.setdefault(q, [])
            if qa.get("flag") != "toxic":
                question_map[q].append({"answer": qa["answer"], "job_title": r.job_title})
    return {
        "company_name": company,
        "total_reviews": len(comp_reviews),
        "job_titles": sorted(job_titles),
        "metrics": metrics_list,
        "questions": [{"question": q, "answers": a} for q, a in question_map.items() if a],
    }


@router.get("/analytics")
async def get_company_analytics(
    company: str | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get aggregated anonymous analytics. Requires at least one submitted review."""
    access = await db.execute(
        select(func.count()).select_from(CompanyReview).where(
            CompanyReview.user_id == user.id, CompanyReview.is_valid == True,
        )
    )
    if (access.scalar() or 0) == 0:
        raise HTTPException(403, "Поделитесь отзывом о своей компании, чтобы получить доступ к аналитике")

    companies_q = await db.execute(
        select(
            CompanyReview.company_name, CompanyReview.company_name_normalized,
            func.count().label("review_count"), func.avg(CompanyReview.quality_score).label("avg_quality"),
        )
        .where(CompanyReview.is_valid == True)
        .group_by(CompanyReview.company_name, CompanyReview.company_name_normalized)
        .having(func.count() >= 1)
        .order_by(func.count().desc())
    )
    companies = [
        {"company_name": row[0], "normalized": row[1], "review_count": row[2], "avg_quality": round(row[3], 1) if row[3] else 0}
        for row in companies_q.fetchall()
    ]

    all_reviews = (await db.execute(select(CompanyReview).where(CompanyReview.is_valid == True))).scalars().all()

    salary_by_company = []
    ratings_by_company = []
    for comp in companies:
        comp_reviews = [r for r in all_reviews if r.company_name_normalized == comp["normalized"]]
        sal = _build_salary_entry(comp["company_name"], comp_reviews)
        if sal:
            salary_by_company.append(sal)
        rat = _build_rating_entry(comp["company_name"], comp_reviews)
        if rat:
            ratings_by_company.append(rat)

    company_detail = _build_company_detail(company, all_reviews) if company else None

    return {
        "companies": companies,
        "salary_by_company": salary_by_company,
        "ratings_by_company": ratings_by_company,
        "detail": company_detail,
    }


@router.delete("/{review_id}")
async def delete_review(
    review_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete own review."""
    result = await db.execute(
        select(CompanyReview).where(
            CompanyReview.id == review_id,
            CompanyReview.user_id == user.id,
        )
    )
    review = result.scalar_one_or_none()
    if not review:
        raise HTTPException(404, "Отзыв не найден")
    await db.delete(review)
    await db.commit()
    return {"ok": True}
