"""OAuthAccount: unified storage for external OAuth grants.

One row per (user, provider, external_account_id) — so a single employer can
link multiple Google Calendars or separate personal + corporate Microsoft
tenants. Tokens are stored encrypted via ``crypto_service``; the raw values
never live unencrypted in the DB.

``status`` state machine:
    active        → tokens are fresh (or within leeway of expires_at)
    refreshing    → short-lived lock grabbed by a worker mid-refresh
    expired       → refresh failed with invalid_grant → needs re-auth
    revoked       → user or admin disconnected
    error         → transient / unknown failure; retry path will re-try
"""

from __future__ import annotations

import uuid

from sqlalchemy import (
    Column,
    DateTime,
    ForeignKey,
    Integer,
    LargeBinary,
    String,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.sql import func

from app.database import Base


def _uuid() -> str:
    return str(uuid.uuid4())


class OAuthAccount(Base):
    __tablename__ = "oauth_accounts"

    id = Column(UUID(as_uuid=False), primary_key=True, default=_uuid)
    user_id = Column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    provider = Column(String(30), nullable=False)  # google|microsoft|yandex|caldav|hh|zoom|slack
    external_account_id = Column(String(255), nullable=False)  # sub / oid / login
    display_name = Column(String(255), nullable=True)
    access_token_enc = Column(LargeBinary, nullable=True)
    refresh_token_enc = Column(LargeBinary, nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=True)
    scopes = Column(JSONB, nullable=False, default=list)
    status = Column(String(20), nullable=False, default="active")
    last_refreshed_at = Column(DateTime(timezone=True), nullable=True)
    last_error = Column(String(500), nullable=True)
    consecutive_refresh_failures = Column(Integer, nullable=False, default=0)
    provider_metadata = Column(JSONB, nullable=True)  # tenant_id for MS, server_url for CalDAV, etc.
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False,
    )

    def __repr__(self) -> str:
        return f"<OAuthAccount {self.provider}:{self.external_account_id} status={self.status}>"
