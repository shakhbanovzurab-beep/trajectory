from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.services.auth_service import get_current_user
from app.services.skill_gap_service import get_skill_gap

router = APIRouter()


@router.get("/skill-gap")
async def skill_gap_analysis(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await get_skill_gap(db, user)
