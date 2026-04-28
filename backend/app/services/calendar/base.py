"""Shared DTOs and the CalendarProvider interface.

Each provider (Google, Microsoft, CalDAV) implements this ABC. The orchestrator
is provider-agnostic; all provider specifics (syncToken vs deltaLink vs CTag,
watch channel vs subscription vs polling) live behind these methods.
"""

from __future__ import annotations

import abc
from dataclasses import dataclass, field
from datetime import datetime


@dataclass(frozen=True)
class ExternalEvent:
    """Normalized calendar event as exposed by a provider."""

    external_id: str
    ical_uid: str | None
    etag: str | None
    title: str
    description: str | None
    start_at: datetime
    end_at: datetime
    location: str | None
    html_link: str | None
    is_cancelled: bool
    rrule: str | None
    organizer_email: str | None
    attendees: tuple[str, ...] = field(default_factory=tuple)
    raw: dict = field(default_factory=dict)


@dataclass(frozen=True)
class DeletedEvent:
    """Tombstone returned by incremental sync for events removed externally."""

    external_id: str


@dataclass(frozen=True)
class SyncResult:
    """Outcome of one sync pass (full or incremental)."""

    events: tuple[ExternalEvent, ...]
    deleted: tuple[DeletedEvent, ...]
    next_sync_token: str | None
    next_delta_link: str | None
    next_ctag: str | None


@dataclass(frozen=True)
class PushChannel:
    """An active push-notification subscription."""

    channel_id: str
    resource_id: str | None
    expiration: datetime
    client_state: str


@dataclass(frozen=True)
class NotificationEnvelope:
    """Validated incoming push notification — what the webhook handler produces."""

    channel_id: str
    resource_state: str | None  # sync|exists|not_exists (Google) or subscription event (MS)
    msg_id: str


class CalendarProvider(abc.ABC):
    """Provider-facing interface for two-way calendar sync."""

    provider_key: str

    @abc.abstractmethod
    async def list_calendars(self, access_token: str) -> tuple[dict, ...]:
        """Return the user's calendars (id, summary, primary, time_zone)."""

    @abc.abstractmethod
    async def full_sync(self, *, access_token: str, calendar_id: str) -> SyncResult:
        """Initial sync — returns all events + a sync_token for the next pass."""

    @abc.abstractmethod
    async def incremental_sync(
        self,
        *,
        access_token: str,
        calendar_id: str,
        sync_token: str | None,
        delta_link: str | None,
        ctag: str | None,
    ) -> SyncResult:
        """Resume sync from the last bookmark. Falls back to full_sync on 410."""

    @abc.abstractmethod
    async def create_event(
        self,
        *,
        access_token: str,
        calendar_id: str,
        event: ExternalEvent,
    ) -> ExternalEvent:
        """Push a Trajectory event to the provider. Returns provider's view with id+etag."""

    @abc.abstractmethod
    async def update_event(
        self,
        *,
        access_token: str,
        calendar_id: str,
        external_id: str,
        etag: str | None,
        event: ExternalEvent,
    ) -> ExternalEvent:
        """Update an existing provider event (If-Match on etag when supplied)."""

    @abc.abstractmethod
    async def delete_event(
        self,
        *,
        access_token: str,
        calendar_id: str,
        external_id: str,
    ) -> None:
        """Remove an event from the provider. Must be idempotent."""

    @abc.abstractmethod
    async def register_push(
        self,
        *,
        access_token: str,
        calendar_id: str,
        webhook_url: str,
        client_state: str,
    ) -> PushChannel | None:
        """Subscribe to push notifications. Returns ``None`` if not supported."""

    @abc.abstractmethod
    async def unregister_push(
        self, *, access_token: str, channel: PushChannel,
    ) -> None:
        """Tear down a push subscription."""

    @abc.abstractmethod
    def parse_notification(self, headers: dict, body: bytes) -> NotificationEnvelope:
        """Turn a raw HTTP notification into a NotificationEnvelope."""


class SyncTokenExpiredError(Exception):
    """Provider rejected our sync_token / delta_link — caller must full_sync."""
