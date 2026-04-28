"""LiveKit adapter — Trajectory's default conferencing backend.

Wraps the existing ``MeetingRoom`` row pattern: the meeting_id is the room
UUID, the join URL is our standalone ``/meet/{room_id}`` SPA entry point.
No external HTTP calls happen here — LiveKit tokens are minted on demand
by the existing calendar API.
"""

from __future__ import annotations

import uuid

from app.services.conferencing.base import (
    ConferencingProvider,
    MeetingArtifact,
    MeetingRequest,
)


class LiveKitConferencingProvider(ConferencingProvider):
    provider_key = "livekit"
    requires_oauth = False

    def __init__(self, base_url: str = "https://trajectory.tech/meet") -> None:
        self._base_url = base_url.rstrip("/")

    async def create_meeting(
        self,
        *,
        request: MeetingRequest,
        access_token: str | None = None,
    ) -> MeetingArtifact:
        room_id = str(uuid.uuid4())
        join_url = f"{self._base_url}/{room_id}"
        return MeetingArtifact(
            provider=self.provider_key,
            meeting_id=room_id,
            join_url=join_url,
            host_url=f"{join_url}?host=1",
            password=None,
            recording_policy="ask",
            extra={"topic": request.topic},
        )

    async def cancel_meeting(
        self,
        *,
        meeting_id: str,
        access_token: str | None = None,
    ) -> None:
        # LiveKit rooms are lazy — no teardown required; the UI flags the
        # linked calendar event as cancelled and the room simply isn't joined.
        return None
