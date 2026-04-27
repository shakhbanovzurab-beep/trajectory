from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, func, or_, cast, String
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.models.saved_search import SavedSearch
from app.models.vacancy import Vacancy
from app.services.auth_service import get_current_user
from app.utils.sql import escape_like
from app.services.stats_service import DIRECTION_MAP

router = APIRouter()


class SavedSearchCreate(BaseModel):
    name: str
    filters: dict
    notify: bool = False


class SavedSearchUpdate(BaseModel):
    name: str | None = None
    filters: dict | None = None
    notify: bool | None = None


def _build_vacancy_filters(f: dict) -> list:
    """Build SQLAlchemy filter list from saved search filters dict."""
    conditions = [
        Vacancy.archived == False,
        Vacancy.moderation_status == "approved",
        or_(Vacancy.expires_at.is_(None), Vacancy.expires_at > func.now()),
    ]

    if f.get("search"):
        pattern = f"%{escape_like(f['search'])}%"
        conditions.append(
            or_(
                Vacancy.title.ilike(pattern),
                Vacancy.company.ilike(pattern),
                cast(Vacancy.key_skills, String).ilike(pattern),
            )
        )
    if f.get("direction"):
        db_dir = DIRECTION_MAP.get(f["direction"], f["direction"])
        conditions.append(Vacancy.direction.ilike(f"%{escape_like(db_dir)}%"))
    if f.get("experience"):
        conditions.append(Vacancy.experience == f["experience"])
    if f.get("area"):
        conditions.append(Vacancy.area.ilike(f"%{escape_like(f['area'])}%"))
    if f.get("salary_from") is not None:
        conditions.append(
            or_(
                Vacancy.salary_from >= f["salary_from"],
                Vacancy.salary_to >= f["salary_from"],
            )
        )
    if f.get("salary_to") is not None:
        conditions.append(
            or_(
                Vacancy.salary_to <= f["salary_to"],
                Vacancy.salary_from <= f["salary_to"],
            )
        )
    if f.get("has_salary"):
        conditions.append(
            or_(
                Vacancy.salary_from.isnot(None),
                Vacancy.salary_to.isnot(None),
            )
        )
    if f.get("skill"):
        conditions.append(cast(Vacancy.key_skills, String).ilike(f"%{escape_like(f['skill'])}%"))
    return conditions


@router.get("/saved-searches")
async def list_saved_searches(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(SavedSearch).where(SavedSearch.user_id == user.id).order_by(SavedSearch.created_at.desc())
    )
    searches = result.scalars().all()

    data = []
    for s in searches:
        # Get current count for this search
        filters = _build_vacancy_filters(s.filters)
        count_result = await db.execute(select(func.count()).select_from(Vacancy).where(*filters))
        current_count = count_result.scalar() or 0
        new_count = max(0, current_count - s.last_count)

        data.append(
            {
                "id": s.id,
                "name": s.name,
                "filters": s.filters,
                "notify": s.notify,
                "currentCount": current_count,
                "newCount": new_count,
                "createdAt": s.created_at.isoformat() if s.created_at else None,
            }
        )

    return data


@router.post("/saved-searches")
async def create_saved_search(
    body: SavedSearchCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # Count existing
    existing = await db.execute(select(func.count()).select_from(SavedSearch).where(SavedSearch.user_id == user.id))
    if (existing.scalar() or 0) >= 20:
        raise HTTPException(400, "Maximum 20 saved searches allowed")

    # Get initial count
    filters = _build_vacancy_filters(body.filters)
    count_result = await db.execute(select(func.count()).select_from(Vacancy).where(*filters))
    initial_count = count_result.scalar() or 0

    search = SavedSearch(
        user_id=user.id,
        name=body.name,
        filters=body.filters,
        notify=body.notify,
        last_count=initial_count,
    )
    db.add(search)
    await db.commit()
    await db.refresh(search)

    return {
        "id": search.id,
        "name": search.name,
        "filters": search.filters,
        "notify": search.notify,
        "currentCount": initial_count,
        "newCount": 0,
        "createdAt": search.created_at.isoformat() if search.created_at else None,
    }


@router.put("/saved-searches/{search_id}")
async def update_saved_search(
    search_id: int,
    body: SavedSearchUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(SavedSearch).where(SavedSearch.id == search_id, SavedSearch.user_id == user.id))
    search = result.scalar_one_or_none()
    if not search:
        raise HTTPException(404, "Saved search not found")

    if body.name is not None:
        search.name = body.name
    if body.filters is not None:
        search.filters = body.filters
    if body.notify is not None:
        search.notify = body.notify

    await db.commit()
    return {"ok": True}


@router.delete("/saved-searches/{search_id}")
async def delete_saved_search(
    search_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(SavedSearch).where(SavedSearch.id == search_id, SavedSearch.user_id == user.id))
    search = result.scalar_one_or_none()
    if not search:
        raise HTTPException(404, "Saved search not found")

    await db.delete(search)
    await db.commit()
    return {"ok": True}


@router.post("/saved-searches/{search_id}/mark-seen")
async def mark_search_seen(
    search_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(SavedSearch).where(SavedSearch.id == search_id, SavedSearch.user_id == user.id))
    search = result.scalar_one_or_none()
    if not search:
        raise HTTPException(404, "Saved search not found")

    # Update last_count to current
    filters = _build_vacancy_filters(search.filters)
    count_result = await db.execute(select(func.count()).select_from(Vacancy).where(*filters))
    search.last_count = count_result.scalar() or 0
    await db.commit()
    return {"ok": True}
