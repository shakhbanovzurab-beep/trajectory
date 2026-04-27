"""Per-company notification channels + event routing rules.

``NotificationChannel`` = one concrete destination (a Slack webhook URL, a
Telegram chat id, an email mailbox). ``config_enc`` holds the channel's
secrets encrypted via ``crypto_service`` — webhook URL, bot token, etc.

``NotificationRoute`` = "when event X happens for company Y, fire this
channel" — a narrow join table that lets a single event (e.g. ``interview.
scheduled``) fan out to email + Slack + Telegram in parallel.
"""

from __future__ import annotations

import uuid

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    LargeBinary,
    String,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.sql import func

from app.database import Base


def _uuid() -> str:
    return str(uuid.uuid4())


class NotificationChannel(Base):
    __tablename__ = "notification_channels"

    id = Column(UUID(as_uuid=False), primary_key=True, default=_uuid)
    company_id = Column(Integer, nullable=False, index=True)
    channel_type = Column(String(20), nullable=False)  # slack|mattermost|telegram|email
    display_name = Column(String(200), nullable=True)
    config_enc = Column(LargeBinary, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False,
    )
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )


class NotificationRoute(Base):
    __tablename__ = "notification_routes"

    id = Column(UUID(as_uuid=False), primary_key=True, default=_uuid)
    company_id = Column(Integer, nullable=False, index=True)
    event_type = Column(String(64), nullable=False, index=True)
    channel_id = Column(
        UUID(as_uuid=False),
        ForeignKey("notification_channels.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    template_override = Column(String(100), nullable=True)
    created_at = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False,
    )
