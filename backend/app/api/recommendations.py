from fastapi import APIRouter, Depends, UploadFile, File, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.construction_student_profile import ConstructionStudentProfile
from app.models.recommendation_feedback import RecommendationFeedback
from app.models.user import User
from app.models.vacancy import Vacancy
from app.schemas.vacancy import VacancySchema
from app.services import recsys_client
from app.services.auth_service import get_current_user
from app.services.recommendation_service import get_recommendations, get_recommendations_from_text

router = APIRouter()


@router.get("/recommendations")
async def recommendations_from_profile(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=50),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Neural recsys first; legacy text path / popular vacancies as fallback."""
    neural = await _recsys_recommendations(db, user, page, limit)
    if neural is not None:
        return neural
    if not user.resume_text or not user.resume_text.strip():
        return await _cold_start(db, user, page, limit)
    return await get_recommendations_from_text(
        db, user.resume_text, page=page, limit=limit,
        onboarding=user.onboarding, user_id=user.id,
    )


async def _recsys_recommendations(
    db: AsyncSession, user: User, page: int, limit: int,
) -> list[dict] | None:
    """Ask the recsys service; return ordered results or None to fall back."""
    profile = (await db.execute(
        select(ConstructionStudentProfile).where(ConstructionStudentProfile.user_id == user.id)
    )).scalar_one_or_none()
    if profile is None:
        return None
    ranked = await recsys_client.recommend_vacancies(user, profile, top_k=page * limit)
    if not ranked:
        return None
    window = ranked[(page - 1) * limit: page * limit]
    return await _hydrate(db, window)


async def _hydrate(db: AsyncSession, ranked: list[dict]) -> list[dict]:
    """Load vacancies for ranked ids, preserving recsys order."""
    ids = [r["vacancy_id"] for r in ranked]
    rows = (await db.execute(select(Vacancy).where(Vacancy.id.in_(ids)))).scalars().all()
    by_id = {v.id: v for v in rows}
    items = []
    for r in ranked:
        v = by_id.get(r["vacancy_id"])
        if v is None:
            continue
        items.append({
            "vacancy": _to_schema(v),
            "match_score": r["match_score"],
            "explanation": "Подобрано нейросетевым ядром по вашему профилю",
        })
    return items


def _to_schema(v: Vacancy) -> VacancySchema:
    return VacancySchema(
        id=v.id, title=v.title, company=v.company,
        salary_from=v.salary_from, salary_to=v.salary_to,
        experience=v.experience, key_skills=v.key_skills or [],
        area=v.area, published_at=v.published_at.isoformat() if v.published_at else "",
        url=v.url, direction=v.direction,
    )


async def _cold_start(
    db: AsyncSession, user: User, page: int, limit: int,
) -> list[dict]:
    """Show popular recent vacancies for users without a resume."""
    onb = user.onboarding or {}
    direction = onb.get("desired_direction")

    stmt = (
        select(Vacancy)
        .where(Vacancy.archived.is_(False))
        .order_by(Vacancy.published_at.desc())
    )
    if direction:
        from app.services.recommendation_service import _resolve_directions
        dirs = _resolve_directions(direction)
        if dirs:
            stmt = stmt.where(Vacancy.direction.in_(dirs))

    offset = (page - 1) * limit
    stmt = stmt.offset(offset).limit(limit)
    result = await db.execute(stmt)
    vacancies = result.scalars().all()

    return [
        {
            "vacancy": VacancySchema(
                id=v.id, title=v.title, company=v.company,
                salary_from=v.salary_from, salary_to=v.salary_to,
                experience=v.experience, key_skills=v.key_skills or [],
                area=v.area, published_at=v.published_at.isoformat(),
                url=v.url, direction=v.direction,
            ),
            "match_score": 0,
            "explanation": "Популярная вакансия — загрузите резюме для персональных рекомендаций",
        }
        for v in vacancies
    ]


@router.post("/recommendations")
async def recommendations(
    file: UploadFile = File(...),
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=50),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    file_bytes = await file.read()
    return await get_recommendations(
        db, file_bytes, file.filename or "resume.pdf",
        page=page, limit=limit, onboarding=user.onboarding,
        user_id=user.id,
    )


class FeedbackRequest(BaseModel):
    vacancy_id: str
    signal: str  # like | dislike


@router.post("/recommendations/feedback")
async def recommendation_feedback(
    req: FeedbackRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Record explicit like/dislike on a recommendation (recsys ranking signal)."""
    if req.signal not in {"like", "dislike"}:
        raise HTTPException(status_code=400, detail="Invalid signal")
    db.add(RecommendationFeedback(
        user_id=user.id, vacancy_id=req.vacancy_id, signal=req.signal,
    ))
    await db.commit()
    return {"ok": True}
