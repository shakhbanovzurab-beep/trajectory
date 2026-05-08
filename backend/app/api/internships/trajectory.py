"""Education trajectory endpoints — generate (admin/student) and view."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.internship import TrajectoryOut
from app.services.auth_service import get_current_user
from app.services.internships import (
    agreement_service as ag_svc,
    notification_service as notif,
    trajectory_service,
)

router = APIRouter(prefix="/internships", tags=["internships"])


@router.post("/agreements/{agreement_id}/trajectory/generate", response_model=TrajectoryOut)
async def generate_trajectory(
    agreement_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TrajectoryOut:
    ag = await ag_svc.get_or_404(db, agreement_id)
    if user.id != ag.student_id and not user.is_admin:
        raise HTTPException(403, "Только студент или администратор может сгенерировать траекторию")
    if ag.status != "completed":
        raise HTTPException(409, "Соглашение ещё не завершено")
    record = await trajectory_service.generate(db, ag)
    await db.commit()
    await db.refresh(record)
    if record.status == "generated":
        student = await db.get(User, ag.student_id)
        if student is not None:
            await notif.notify_trajectory_ready(
                db,
                student_id=student.id,
                student_email=student.email,
                student_name=student.name,
            )
            await db.commit()
    return TrajectoryOut.model_validate(record)


@router.get("/me/trajectories", response_model=list[TrajectoryOut])
async def list_my_trajectories(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[TrajectoryOut]:
    rows = await trajectory_service.list_for_student(db, user.id)
    return [TrajectoryOut.model_validate(r) for r in rows]


@router.get("/me/trajectories/latest", response_model=TrajectoryOut | None)
async def latest_trajectory(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TrajectoryOut | None:
    row = await trajectory_service.latest_for_student(db, user.id)
    return TrajectoryOut.model_validate(row) if row else None
