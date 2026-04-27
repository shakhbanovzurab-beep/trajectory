import asyncio

from fastapi import APIRouter, Depends
from sqlalchemy import select, delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.models.vacancy import Vacancy
from app.models.favorite_vacancy import FavoriteVacancy
from app.services.auth_service import get_current_user
from app.schemas.vacancy import VacancySchema

router = APIRouter()


@router.get("/favorites")
async def list_favorites(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Vacancy)
        .join(FavoriteVacancy, FavoriteVacancy.vacancy_id == Vacancy.id)
        .where(FavoriteVacancy.user_id == user.id)
        .order_by(FavoriteVacancy.created_at.desc())
    )
    vacancies = result.scalars().all()
    return [
        VacancySchema(
            id=v.id,
            title=v.title,
            company=v.company,
            salary_from=v.salary_from,
            salary_to=v.salary_to,
            experience=v.experience,
            key_skills=v.key_skills or [],
            area=v.area,
            published_at=v.published_at.isoformat(),
            url=v.url,
            direction=v.direction,
        )
        for v in vacancies
    ]


@router.get("/favorites/ids")
async def list_favorite_ids(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(FavoriteVacancy.vacancy_id).where(FavoriteVacancy.user_id == user.id))
    return [row[0] for row in result.fetchall()]


@router.post("/favorites/{vacancy_id}")
async def add_favorite(
    vacancy_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    existing = await db.execute(
        select(FavoriteVacancy).where(
            FavoriteVacancy.user_id == user.id,
            FavoriteVacancy.vacancy_id == vacancy_id,
        )
    )
    if existing.scalar_one_or_none():
        return {"ok": True}

    from app.services import event_tracking_service as _evt
    fav = FavoriteVacancy(user_id=user.id, vacancy_id=vacancy_id)
    db.add(fav)
    await db.commit()
    asyncio.create_task(_evt.track("favorite", user_id=user.id, event_data={"vacancy_id": vacancy_id}))
    return {"ok": True}


@router.delete("/favorites/{vacancy_id}")
async def remove_favorite(
    vacancy_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await db.execute(
        delete(FavoriteVacancy).where(
            FavoriteVacancy.user_id == user.id,
            FavoriteVacancy.vacancy_id == vacancy_id,
        )
    )
    await db.commit()
    return {"ok": True}
