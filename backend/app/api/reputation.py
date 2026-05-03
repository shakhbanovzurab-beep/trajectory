"""Public reputation endpoint — reads from the user_reputation view."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.schemas.side_job import ReputationOut

router = APIRouter(prefix="/users", tags=["reputation"])


_QUERY = text("""
    SELECT user_id,
           avg_score,
           total_ratings,
           jobs_rated,
           closed_count,
           winner_count,
           winner_rate,
           on_time_rate,
           dispute_lost_rate
      FROM user_reputation
     WHERE user_id = :user_id
""")


def _empty(user_id: str) -> ReputationOut:
    return ReputationOut(
        user_id=user_id,
        avg_score=None,
        total_ratings=0,
        jobs_rated=0,
        closed_count=0,
        winner_count=0,
        winner_rate=None,
        on_time_rate=None,
        dispute_lost_rate=0.0,
    )


@router.get("/{user_id}/reputation", response_model=ReputationOut)
async def get_reputation(
    user_id: str,
    db: AsyncSession = Depends(get_db),
) -> ReputationOut:
    row = (await db.execute(_QUERY, {"user_id": user_id})).first()
    if row is None:
        return _empty(user_id)
    return ReputationOut(
        user_id=user_id,
        avg_score=float(row.avg_score) if row.avg_score is not None else None,
        total_ratings=int(row.total_ratings or 0),
        jobs_rated=int(row.jobs_rated or 0),
        closed_count=int(row.closed_count or 0),
        winner_count=int(row.winner_count or 0),
        winner_rate=float(row.winner_rate) if row.winner_rate is not None else None,
        on_time_rate=float(row.on_time_rate) if row.on_time_rate is not None else None,
        dispute_lost_rate=float(row.dispute_lost_rate or 0),
    )
