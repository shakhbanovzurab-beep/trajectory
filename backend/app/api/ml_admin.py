"""Admin endpoints for ML ranker management."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.ml_model import MLModel, MLTrainingRun
from app.models.user import User
from app.services.auth_service import get_current_user
from app.ml import model_registry

router = APIRouter(prefix="/admin/ml", tags=["ml-admin"])


def _require_admin(user: User = Depends(get_current_user)) -> User:
    if not getattr(user, "is_admin", False):
        raise HTTPException(403, "Admin required")
    return user


@router.get("/models")
async def list_models(
    _user: User = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    rows = (await db.execute(
        select(MLModel).order_by(MLModel.trained_at.desc()).limit(20)
    )).scalars()
    return [
        {
            "id": m.id, "name": m.name, "version": m.version,
            "is_active": m.is_active, "metrics": m.metrics, "trained_at": m.trained_at,
        }
        for m in rows
    ]


@router.get("/runs")
async def list_runs(
    _user: User = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    rows = (await db.execute(
        select(MLTrainingRun).order_by(MLTrainingRun.started_at.desc()).limit(20)
    )).scalars()
    return [
        {
            "id": r.id, "status": r.status, "started_at": r.started_at,
            "finished_at": r.finished_at, "n_examples": r.n_examples,
            "error": r.error,
        }
        for r in rows
    ]


@router.post("/reload")
async def reload_model(
    _user: User = Depends(_require_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Hot-reload the active model from disk without restarting."""
    model = (await db.execute(
        select(MLModel).where(MLModel.is_active.is_(True), MLModel.name == "ranker_v1")
    )).scalar_one_or_none()

    if not model:
        return {"ok": False, "reason": "No active model found"}

    ok = model_registry.load_active(model.name, model.version, model.path)
    return {"ok": ok, "version": model.version}
