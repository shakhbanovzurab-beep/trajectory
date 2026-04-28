"""Calendar sync state, mapping, push channels, notification idempotency.

These tables are populated and mutated only by the sync engine
(``app.services.calendar``). External systems never touch them directly —
they arrive via push notification (``/api/integrations/{provider}/
notifications``) or cron polling, both of which enqueue ARQ jobs.

Design notes:
- ``calendar_sync_state`` is 1:1 with ``calendar_integrations`` but lives in
  its own table so a failing sync doesn't block updates to connection
  settings (timezone, color, default_conference).
- ``external_event_mapping`` is the join between our local ``calendar_events``
  and the provider's opaque event ids. ``direction`` records who owns the
  write path so we don't loop (outbound pushes skip inbound notifications
  for the same etag).
- ``calendar_watch_channels`` holds the push-notification subscription —
  renewed hourly by cron.
- ``calendar_sync_notifications`` is a short-TTL idempotency table for
  incoming push notifications (channel_id + msg_id dedup).
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.sql import func

from app.database import Base


def _uuid() -> str:
    return str(uuid.uuid4())


class CalendarSyncState(Base):
    """Per-integration sync bookmarks and error accounting."""

    __tablename__ = "calendar_sync_state"

    integration_id = Column(Integer, primary_key=True)
    sync_token = Column(Text, nullable=True)  # Google Calendar syncToken
    delta_link = Column(Text, nullable=True)  # MS Graph @odata.deltaLink
    ctag = Column(String(255), nullable=True)  # CalDAV collection tag
    last_full_sync_at = Column(DateTime(timezone=True), nullable=True)
    last_incremental_sync_at = Column(DateTime(timezone=True), nullable=True)
    last_error = Column(Text, nullable=True)
    consecutive_failures = Column(Integer, nullable=False, default=0)
    backoff_until = Column(DateTime(timezone=True), nullable=True)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )


class ExternalEventMapping(Base):
    """Join between Trajectory events and external provider events."""

    __tablename__ = "external_event_mapping"

    id = Column(UUID(as_uuid=False), primary_key=True, default=_uuid)
    integration_id = Column(Integer, nullable=False, index=True)
    trajectory_event_id = Column(
        Integer,
        ForeignKey("calendar_events.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    external_event_id = Column(String(255), nullable=False)
    external_etag = Column(String(255), nullable=True)
    external_ical_uid = Column(String(500), nullable=True, index=True)
    external_html_link = Column(Text, nullable=True)
    direction = Column(String(10), nullable=False, default="bidirectional")
    last_synced_at = Column(DateTime(timezone=True), nullable=True)
    deleted_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False,
    )

    __table_args__ = (
        UniqueConstraint(
            "integration_id",
            "external_event_id",
            name="uq_external_event_mapping_integration_external",
        ),
    )


class CalendarWatchChannel(Base):
    """An active push-notification subscription at an external provider."""

    __tablename__ = "calendar_watch_channels"

    id = Column(UUID(as_uuid=False), primary_key=True, default=_uuid)
    integration_id = Column(Integer, nullable=False, index=True)
    provider = Column(String(30), nullable=False)
    channel_id = Column(String(128), nullable=False, unique=True)
    resource_id = Column(String(255), nullable=True)
    expiration = Column(DateTime(timezone=True), nullable=False, index=True)
    client_state = Column(String(128), nullable=False)
    webhook_secret_enc = Column(LargeBinary, nullable=True)
    created_at = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False,
    )


class CalendarSyncNotification(Base):
    """Idempotency guard for incoming provider push notifications."""

    __tablename__ = "calendar_sync_notifications"

    id = Column(BigInteger, primary_key=True, autoincrement=True)
    channel_id = Column(String(128), nullable=False)
    resource_state = Column(String(32), nullable=True)
    msg_id = Column(String(128), nullable=False)
    received_at = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False,
    )

    __table_args__ = (
        UniqueConstraint(
            "channel_id", "msg_id", name="uq_calendar_sync_notification_dedup",
        ),
    )


def _now() -> datetime:
    return datetime.utcnow()
