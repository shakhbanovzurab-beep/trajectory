"""«Моя траектория» endpoints — generate, view active, version history, XP."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.trajectory import StudentTrajectory
from app.models.user import User
from app.schemas.trajectory import (
    GenerateTrajectoryIn,
    TrajectoryOut,
    TrajectoryVersionOut,
)
from app.services import trajectory_service as svc
from app.services.auth_service import get_current_user
from app.services.trajectory_service import TrajectoryError

router = APIRouter(prefix="/trajectory", tags=["trajectory"])


def _to_out(record: StudentTrajectory) -> TrajectoryOut:
    total = svc.xp_total(record.xp_snapshot)
    out = TrajectoryOut.model_validate(record)
    out.xp_total = total
    out.professional_level = svc.professional_level(total)
    return out


@router.post("/generate", response_model=TrajectoryOut)
async def generate_trajectory(
    body: GenerateTrajectoryIn,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TrajectoryOut:
    try:
        record = await svc.generate(db, user, body)
    except TrajectoryError as exc:
        raise HTTPException(502, f"Не удалось сгенерировать траекторию: {exc}") from exc
    await db.commit()
    await db.refresh(record)
    return _to_out(record)


@router.get("/me", response_model=TrajectoryOut | None)
async def my_trajectory(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TrajectoryOut | None:
    record = await svc.active_for_student(db, user.id)
    return _to_out(record) if record else None


@router.get("/me/versions", response_model=list[TrajectoryVersionOut])
async def my_versions(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[TrajectoryVersionOut]:
    rows = await svc.list_versions(db, user.id)
    return [TrajectoryVersionOut.model_validate(r) for r in rows]


@router.get("/me/versions/{version}", response_model=TrajectoryOut)
async def my_version(
    version: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TrajectoryOut:
    record = await svc.get_version(db, user.id, version)
    if record is None:
        raise HTTPException(404, "Версия траектории не найдена")
    return _to_out(record)


@router.post("/me/nodes/{node_id}/done", response_model=TrajectoryOut)
async def complete_node(
    node_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TrajectoryOut:
    try:
        record = await svc.mark_node_done(db, user, node_id)
    except TrajectoryError as exc:
        raise HTTPException(404, str(exc)) from exc
    await db.commit()
    await db.refresh(record)
    return _to_out(record)
