"""Persistent models for the integrations webhook pipeline.

These tables supersede the legacy ``calendar_webhooks`` DDL that was defined
inline in ``app/api/calendar.py``. New code writes to ``outbound_webhooks`` /
``webhook_deliveries`` via ``app.services.webhook_dispatcher`` (Phase 4). The
legacy table is kept untouched in this migration so the existing Zapier/Make
hooks keep firing until the Phase 4 cut-over.

``dead_letters`` is queue-agnostic: anything retried to exhaustion lands here
(webhooks, OAuth refresh, calendar sync). ``kek_versions`` is an audit trail
for KEK rotations performed via crypto_service.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    LargeBinary,
    String,
    Text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.sql import func

from app.database import Base


def _uuid() -> str:
    return str(uuid.uuid4())


class OutboundWebhook(Base):
    """Subscription by a user to deliver events to an external URL."""

    __tablename__ = "outbound_webhooks"

    id = Column(UUID(as_uuid=False), primary_key=True, default=_uuid)
    owner_id = Column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    url = Column(Text, nullable=False)
    secret_enc = Column(LargeBinary, nullable=False)  # encrypted HMAC shared secret
    events = Column(JSONB, nullable=False, default=list)
    headers = Column(JSONB, nullable=True)  # optional extra headers (e.g. Bearer)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False,
    )


class WebhookDelivery(Base):
    """One attempted (or pending) delivery of a single event to a webhook."""

    __tablename__ = "webhook_deliveries"

    id = Column(UUID(as_uuid=False), primary_key=True, default=_uuid)
    webhook_id = Column(
        UUID(as_uuid=False),
        ForeignKey("outbound_webhooks.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    event_id = Column(UUID(as_uuid=False), nullable=True)  # idempotency handle
    event_type = Column(String(64), nullable=False)
    payload = Column(JSONB, nullable=False)
    status = Column(String(16), nullable=False, default="pending")  # pending|in_flight|delivered|failed|dlq
    attempts = Column(Integer, nullable=False, default=0)
    next_attempt_at = Column(DateTime(timezone=True), nullable=True)
    last_error = Column(Text, nullable=True)
    response_status = Column(Integer, nullable=True)
    response_body_hash = Column(String(64), nullable=True)
    delivered_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class DeadLetter(Base):
    """Jobs that blew through retry budget. Kept for manual replay + audit."""

    __tablename__ = "dead_letters"

    id = Column(UUID(as_uuid=False), primary_key=True, default=_uuid)
    source = Column(String(32), nullable=False)  # webhook|calendar_sync|oauth_refresh|notification
    job_name = Column(String(128), nullable=False)
    job_args = Column(JSON, nullable=False)
    error_class = Column(String(128), nullable=True)
    error_text = Column(Text, nullable=True)
    stack_hash = Column(String(64), nullable=True)
    failed_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    replayed_at = Column(DateTime(timezone=True), nullable=True)


class KekVersion(Base):
    """Audit entry for a Key Encryption Key rotation event."""

    __tablename__ = "kek_versions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    version = Column(Integer, nullable=False, unique=True)
    kid = Column(String(64), nullable=False)  # short key identifier (hash prefix)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    retired_at = Column(DateTime(timezone=True), nullable=True)

    def __repr__(self) -> str:
        suffix = "active" if self.retired_at is None else "retired"
        return f"<KekVersion v{self.version} {self.kid} ({suffix})>"


# Backfill helper: current epoch for migration default
def _now() -> datetime:
    return datetime.utcnow()
