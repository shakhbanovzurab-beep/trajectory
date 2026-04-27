"""Admin metrics API — B2C, B2B, cohorts, RFM, funnel."""

import logging

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.metrics import B2CMetrics, B2BMetrics, CohortMatrix, RFMResponse, FunnelStage
from app.services.auth_service import get_admin_user
from app.services.b2c_metrics_service import get_b2c_metrics
from app.services.b2b_metrics_service import get_b2b_metrics
from app.services.cohort_service import get_cohort_matrix
from app.services.rfm_service import get_rfm

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/admin/metrics", tags=["admin-metrics"])


@router.get("/b2c", response_model=B2CMetrics)
async def b2c_metrics(
    period: int = Query(30, ge=7, le=365),
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> B2CMetrics:
    """Return B2C product, marketing, engagement metrics."""
    data = await get_b2c_metrics(db, period)
    return B2CMetrics(**data)


@router.get("/b2b", response_model=B2BMetrics)
async def b2b_metrics(
    period: int = Query(30, ge=7, le=365),
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> B2BMetrics:
    """Return B2B financial, sales and engagement metrics."""
    data = await get_b2b_metrics(db, period)
    return B2BMetrics(**data)


@router.get("/cohorts", response_model=CohortMatrix)
async def cohort_analysis(
    weeks: int = Query(8, ge=4, le=16),
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> CohortMatrix:
    """Return cohort retention matrix for the last N weeks (8-week cohorts)."""
    return await get_cohort_matrix(db, weeks)


@router.get("/rfm", response_model=RFMResponse)
async def rfm_segments(
    segment: str = Query("b2c", pattern="^(b2c|b2b)$"),
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> RFMResponse:
    """Return RFM segmentation (Champions, Loyal, At Risk, etc.)."""
    return await get_rfm(db, segment)


@router.get("/funnel", response_model=list[FunnelStage])
async def funnel_data(
    period: int = Query(30, ge=7, le=365),
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> list[FunnelStage]:
    """Return conversion funnel: registered → verified → search → apply."""
    data = await get_b2c_metrics(db, period)
    return [FunnelStage(**s) for s in data["funnel"]]
