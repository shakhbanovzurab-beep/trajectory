from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.services.skill_graph_service import get_skill_graph
from app.services.analytics_service import get_analytics_overview

router = APIRouter()


@router.get("/analytics/skill-graph")
async def skill_graph(db: AsyncSession = Depends(get_db)):
    return await get_skill_graph(db)


@router.get("/analytics/overview")
async def analytics_overview(
    direction: Optional[str] = Query(None),
    experience: Optional[str] = Query(None),
    area: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    return await get_analytics_overview(db, direction=direction, experience=experience, area=area)
