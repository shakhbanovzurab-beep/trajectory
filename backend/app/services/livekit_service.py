"""LiveKit helpers for channel live-stream broadcasts."""

import secrets
import logging

from livekit.api import (
    AccessToken, VideoGrants, LiveKitAPI,
    CreateIngressRequest, RTMP_INPUT,
    RoomCompositeEgressRequest, EncodedFileOutput, S3Upload,
)

from app.config import settings

logger = logging.getLogger(__name__)

_API_KEY = settings.livekit_api_key
_API_SECRET = settings.livekit_api_secret
_LK_URL = settings.livekit_url.replace("wss://", "https://")


def generate_broadcast_token(
    room: str, identity: str, name: str, *, is_host: bool,
) -> str:
    """Build a LiveKit JWT with role-based grants."""
    grant = VideoGrants(
        room_join=True,
        room=room,
        can_publish=is_host,
        can_subscribe=True,
        can_publish_data=True,
    )
    token = (
        AccessToken(_API_KEY, _API_SECRET)
        .with_identity(identity)
        .with_name(name)
        .with_grants(grant)
    )
    return token.to_jwt()


async def create_rtmp_ingress(room_name: str, participant_name: str) -> dict:
    """Create an RTMP ingress so the host can stream from OBS."""
    async with LiveKitAPI(_LK_URL, _API_KEY, _API_SECRET) as api:
        identity = f"rtmp-{secrets.token_hex(6)}"
        req = CreateIngressRequest(
            input_type=RTMP_INPUT,
            name=f"broadcast-{room_name}",
            room_name=room_name,
            participant_identity=identity,
            participant_name=participant_name,
        )
        info = await api.ingress.create_ingress(req)
    return {
        "ingress_id": info.ingress_id,
        "rtmp_url": info.url,
        "stream_key": info.stream_key,
    }


async def delete_ingress(ingress_id: str) -> None:
    """Remove an RTMP ingress when the broadcast ends."""
    try:
        async with LiveKitAPI(_LK_URL, _API_KEY, _API_SECRET) as api:
            from livekit.api import DeleteIngressRequest
            await api.ingress.delete_ingress(
                DeleteIngressRequest(ingress_id=ingress_id),
            )
    except Exception:
        logger.warning("Failed to delete ingress %s", ingress_id, exc_info=True)


async def update_participant_publish(
    room: str, identity: str, *, can_publish: bool,
) -> None:
    """Promote or demote a participant's publish permission."""
    from livekit.api import UpdateParticipantRequest, ParticipantPermission
    async with LiveKitAPI(_LK_URL, _API_KEY, _API_SECRET) as api:
        await api.room.update_participant(
            UpdateParticipantRequest(
                room=room,
                identity=identity,
                permission=ParticipantPermission(
                    can_publish=can_publish,
                    can_subscribe=True,
                    can_publish_data=True,
                ),
            ),
        )


async def start_room_recording(room_name: str) -> str | None:
    """Start composite egress recording to S3. Returns egress_id."""
    if not settings.s3_access_key:
        logger.warning("S3 not configured, skipping recording")
        return None
    try:
        s3 = S3Upload(
            access_key=settings.s3_access_key,
            secret=settings.s3_secret_key,
            bucket=settings.s3_bucket,
            endpoint=settings.s3_endpoint_url,
            region="us-east-1",
        )
        req = RoomCompositeEgressRequest(
            room_name=room_name,
            file=EncodedFileOutput(
                filepath=f"recordings/broadcast-{room_name}.mp4",
                s3=s3,
            ),
        )
        async with LiveKitAPI(_LK_URL, _API_KEY, _API_SECRET) as api:
            info = await api.egress.start_room_composite_egress(req)
        return info.egress_id
    except Exception:
        logger.warning("Failed to start recording", exc_info=True)
        return None


async def stop_recording(egress_id: str) -> None:
    """Stop an active egress recording."""
    try:
        from livekit.api import StopEgressRequest
        async with LiveKitAPI(_LK_URL, _API_KEY, _API_SECRET) as api:
            await api.egress.stop_egress(StopEgressRequest(egress_id=egress_id))
    except Exception:
        logger.warning("Failed to stop egress %s", egress_id, exc_info=True)


# ── Monitoring ──────────────────────────────────────────────────────────────

# Soft capacity of a single LiveKit node for 1-on-1 interview rooms. Used only
# to render a load gauge in the admin panel — not a hard limit.
LIVEKIT_SOFT_ROOM_CAPACITY = 80


def _room_to_dict(room) -> dict:
    """Flatten a LiveKit Room proto into a JSON-friendly dict."""
    return {
        "name": room.name,
        "sid": room.sid,
        "num_participants": room.num_participants,
        "num_publishers": getattr(room, "num_publishers", 0),
        "creation_time": room.creation_time,
        "active_recording": getattr(room, "active_recording", False),
    }


async def get_livekit_stats() -> dict:
    """Return a live snapshot of LiveKit load: rooms, participants, capacity.

    Raises on connection failure so the API layer can report it as unavailable.
    """
    from livekit.api import ListRoomsRequest

    async with LiveKitAPI(_LK_URL, _API_KEY, _API_SECRET) as api:
        resp = await api.room.list_rooms(ListRoomsRequest())

    rooms = [_room_to_dict(r) for r in resp.rooms]
    total_participants = sum(r["num_participants"] for r in rooms)
    active_rooms = len(rooms)
    load_pct = round(active_rooms / LIVEKIT_SOFT_ROOM_CAPACITY * 100, 1)
    return {
        "active_rooms": active_rooms,
        "total_participants": total_participants,
        "soft_room_capacity": LIVEKIT_SOFT_ROOM_CAPACITY,
        "load_pct": load_pct,
        "rooms": sorted(rooms, key=lambda r: r["num_participants"], reverse=True),
    }
