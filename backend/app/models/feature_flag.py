"""Feature flags — gradual rollout for integrations features.

A flag is enabled for a user when:
    - their user_id is in ``enabled_for_users``, OR
    - their company_id has ``company_override=true`` in ``company_override``, OR
    - ``enabled_percent`` covers their stable user hash.

The percent bucket uses a hash of (key, user_id) so a given user moves
across the 5%→25%→100% waves deterministically.
"""

from __future__ import annotations

from sqlalchemy import Column, DateTime, Integer, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.sql import func

from app.database import Base


class FeatureFlag(Base):
    __tablename__ = "feature_flags"

    key = Column(String(100), primary_key=True)
    description = Column(String(500), nullable=True)
    enabled_percent = Column(Integer, nullable=False, default=0)  # 0-100
    enabled_for_users = Column(JSONB, nullable=False, default=list)
    company_override = Column(JSONB, nullable=False, default=dict)  # {"<company_id>": true/false}
    created_at = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False,
    )
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )
