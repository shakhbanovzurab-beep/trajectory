"""Admin Hypotheses API — CRUD + AI generation of growth hypotheses."""

import logging

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.metrics import GrowthHypothesis, HypothesisCreate, HypothesisUpdate
from app.services.auth_service import get_admin_user
from app.services.hypotheses_service import (
    create_one,
    delete_one,
    generate_from_metrics,
    get_all,
    update_one,
)
from app.services.metrics_snapshot_service import get_metrics_snapshot

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/admin/hypotheses", tags=["admin-hypotheses"])


@router.get("", response_model=list[GrowthHypothesis])
async def list_hypotheses(
    category: str | None = Query(None),
    status: str | None = Query(None),
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> list[GrowthHypothesis]:
    """List growth hypotheses, optionally filtered by category/status."""
    rows = await get_all(db, category=category, status=status)
    return [GrowthHypothesis(**r) for r in rows]


@router.post("", response_model=GrowthHypothesis, status_code=201)
async def create_hypothesis(
    body: HypothesisCreate,
    period: int = Query(30, ge=7, le=365),
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> GrowthHypothesis:
    """Create a hypothesis manually; AI comment auto-generated from live metrics."""
    try:
        snapshot = await get_metrics_snapshot(db, period)
    except Exception:
        snapshot = None
    row = await create_one(db, body, snapshot=snapshot)
    return GrowthHypothesis(**row)


@router.post("/generate", response_model=list[GrowthHypothesis])
async def generate_hypotheses(
    period: int = Query(30, ge=7, le=365),
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> list[GrowthHypothesis]:
    """Ask DeepSeek to generate hypotheses based on real platform metrics."""
    snapshot = await get_metrics_snapshot(db, period)
    rows = await generate_from_metrics(db, snapshot)
    return [GrowthHypothesis(**r) for r in rows]


@router.put("/{hyp_id}", response_model=GrowthHypothesis)
async def update_hypothesis(
    hyp_id: int,
    body: HypothesisUpdate,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> GrowthHypothesis:
    """Update an existing hypothesis."""
    row = await update_one(db, hyp_id, body)
    if row is None:
        raise HTTPException(status_code=404, detail="Hypothesis not found")
    return GrowthHypothesis(**row)


@router.delete("/{hyp_id}")
async def delete_hypothesis(
    hyp_id: int,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    """Delete a hypothesis by id."""
    ok = await delete_one(db, hyp_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Hypothesis not found")
    return {"ok": True}
