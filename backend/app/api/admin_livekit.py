"""Admin endpoint for live LiveKit monitoring (rooms, participants, load)."""

import logging

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.models.user import User
from app.services import livekit_service
from app.services.auth_service import get_admin_user

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/admin", tags=["admin-livekit"])


class LiveKitRoom(BaseModel):
    name: str
    sid: str
    num_participants: int
    num_publishers: int
    creation_time: int
    active_recording: bool


class LiveKitStats(BaseModel):
    available: bool
    detail: str = ""
    active_rooms: int = 0
    total_participants: int = 0
    soft_room_capacity: int = 0
    load_pct: float = 0.0
    rooms: list[LiveKitRoom] = []


@router.get("/livekit/stats", response_model=LiveKitStats)
async def get_livekit_stats(admin: User = Depends(get_admin_user)):
    """Live snapshot of LiveKit load. Returns available=false if unreachable."""
    try:
        data = await livekit_service.get_livekit_stats()
    except Exception as exc:  # noqa: BLE001
        logger.warning("LiveKit stats unavailable: %s", exc)
        return LiveKitStats(available=False, detail=str(exc))
    return LiveKitStats(available=True, **data)
