"""Append-only audit log for integrations — OAuth, sync, webhooks.

No user-controlled payloads are stored verbatim; we persist a SHA-256 hash
so an attacker can't poison the log with crafted content. Timestamps come
from the DB clock, not the caller, to keep the order total.
"""

from __future__ import annotations

import uuid

from sqlalchemy import Column, DateTime, Integer, String, Text
from sqlalchemy.dialects.postgresql import INET, UUID
from sqlalchemy.sql import func

from app.database import Base


def _uuid() -> str:
    return str(uuid.uuid4())


class IntegrationAuditLog(Base):
    __tablename__ = "integration_audit_log"

    id = Column(UUID(as_uuid=False), primary_key=True, default=_uuid)
    user_id = Column(String, nullable=True, index=True)
    company_id = Column(Integer, nullable=True, index=True)
    provider = Column(String(30), nullable=True)
    action = Column(String(64), nullable=False, index=True)
    payload_hash = Column(String(64), nullable=True)
    ip = Column(INET, nullable=True)
    user_agent = Column(String(500), nullable=True)
    trace_id = Column(String(32), nullable=True)
    error_text = Column(Text, nullable=True)
    occurred_at = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False,
    )
