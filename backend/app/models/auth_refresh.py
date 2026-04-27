"""Persistent refresh-token store.

Each row represents a single issued refresh token. Tokens are opaque random
strings on the wire; we store only their sha256 hash so a DB leak does not
yield usable credentials. Rotation sets `revoked_at`; revocation lookups are
O(1) via the unique index on `token_hash`.
"""

from __future__ import annotations

from sqlalchemy import Column, DateTime, ForeignKey, Index, String
from sqlalchemy.sql import func

from app.database import Base


class RefreshToken(Base):
    __tablename__ = "auth_refresh_tokens"

    id = Column(String, primary_key=True)
    user_id = Column(
        String,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    token_hash = Column(String(64), nullable=False, unique=True)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    user_agent = Column(String(255), nullable=True)
    ip_address = Column(String(45), nullable=True)
    created_at = Column(
        DateTime(timezone=True), nullable=False, server_default=func.now(),
    )

    __table_args__ = (
        Index("ix_auth_refresh_user_active", "user_id", "revoked_at"),
    )
