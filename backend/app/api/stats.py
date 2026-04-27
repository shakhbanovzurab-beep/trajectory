from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.services.stats_service import get_dashboard_stats

router = APIRouter()


@router.get("/stats")
async def stats(
    direction: str | None = Query(None),
    db: AsyncSession = Depends(get_db),
):
    return await get_dashboard_stats(db, direction=direction)
