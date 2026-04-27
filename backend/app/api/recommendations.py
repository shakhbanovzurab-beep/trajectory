from fastapi import APIRouter, Depends, UploadFile, File, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.models.vacancy import Vacancy
from app.schemas.vacancy import VacancySchema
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
    """Get recommendations; falls back to popular vacancies for cold start."""
    if not user.resume_text or not user.resume_text.strip():
        return await _cold_start(db, user, page, limit)
    return await get_recommendations_from_text(
        db, user.resume_text, page=page, limit=limit,
        onboarding=user.onboarding, user_id=user.id,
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
