import logging

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.auth import get_current_user
from app.config import settings
from app.database import get_db
from app.models.user import User
from app.services.push_service import remove_subscription, save_subscription

router = APIRouter()
logger = logging.getLogger(__name__)


class PushSubscriptionIn(BaseModel):
    endpoint: str
    keys: dict


@router.get("/push/vapid-public-key")
async def get_vapid_public_key():
    return {"public_key": settings.vapid_public_key}


@router.post("/push/subscribe")
async def subscribe_push(
    data: PushSubscriptionIn,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await save_subscription(
        db,
        str(current_user.id),
        data.endpoint,
        data.keys,
    )
    return {"status": "ok"}


@router.delete("/push/unsubscribe")
async def unsubscribe_push(
    data: PushSubscriptionIn,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await remove_subscription(db, str(current_user.id), data.endpoint)
    return {"status": "ok"}
