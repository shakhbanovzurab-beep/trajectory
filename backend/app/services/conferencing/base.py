"""Conferencing provider abstraction.

Every video backend (LiveKit, Zoom, Google Meet, Teams, Yandex Telemost)
implements :class:`ConferencingProvider`. Providers that need an OAuth token
declare ``requires_oauth = True`` — the dispatcher then pulls a token via
``oauth_service.get_access_token`` before calling them.
"""

from __future__ import annotations

import abc
from dataclasses import dataclass, field
from datetime import datetime


@dataclass(frozen=True)
class MeetingArtifact:
    """Outcome of creating a conference — what we persist on an interview."""

    provider: str
    meeting_id: str
    join_url: str
    host_url: str | None
    password: str | None
    recording_policy: str | None  # off|cloud|local|ask
    extra: dict = field(default_factory=dict)


@dataclass(frozen=True)
class MeetingRequest:
    """Input to ``create_meeting`` — provider-agnostic."""

    topic: str
    start_at: datetime
    end_at: datetime
    host_email: str | None
    attendees: tuple[str, ...] = ()


class ConferencingProvider(abc.ABC):
    """Minimal interface for provisioning / tearing down meetings."""

    provider_key: str
    requires_oauth: bool = False

    @abc.abstractmethod
    async def create_meeting(
        self,
        *,
        request: MeetingRequest,
        access_token: str | None = None,
    ) -> MeetingArtifact:
        """Provision a meeting. Returns join/host URLs."""

    @abc.abstractmethod
    async def cancel_meeting(
        self,
        *,
        meeting_id: str,
        access_token: str | None = None,
    ) -> None:
        """Tear down the meeting. Must be idempotent."""

    async def update_meeting(
        self,
        *,
        meeting_id: str,
        request: MeetingRequest,
        access_token: str | None = None,
    ) -> MeetingArtifact:
        """Default strategy: delete + recreate. Providers can override."""
        await self.cancel_meeting(meeting_id=meeting_id, access_token=access_token)
        return await self.create_meeting(request=request, access_token=access_token)
