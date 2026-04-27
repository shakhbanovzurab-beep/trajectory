from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.services.salary_stats_service import (
    DIRECTION_SLUG_MAP,
    CITY_SLUG_MAP,
    get_salary_stats,
)

router = APIRouter()


@router.get("/salary/{direction}/{city}")
async def salary_stats(
    direction: str,
    city: str,
    db: AsyncSession = Depends(get_db),
):
    if direction not in DIRECTION_SLUG_MAP or city not in CITY_SLUG_MAP:
        raise HTTPException(status_code=404, detail="Not found")
    result = await get_salary_stats(db, direction, city)
    if result is None:
        raise HTTPException(status_code=404, detail="Not found")
    return result


@router.get("/salary/index")
async def salary_index():
    """Return all available direction × city combinations for sitemap generation."""
    pages = []
    for d_slug, d_name in DIRECTION_SLUG_MAP.items():
        for c_slug, c_name in CITY_SLUG_MAP.items():
            pages.append({
                "direction": d_slug,
                "city": c_slug,
                "directionName": d_name,
                "cityName": c_name or "Удалённо",
                "url": f"/salary/{d_slug}/{c_slug}",
            })
    return pages
