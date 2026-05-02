"""Side-jobs dispute and conversation-link models."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import ARRAY, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class SideJobDispute(Base):
    __tablename__ = "side_job_disputes"
    __table_args__ = (
        Index("ix_sj_disp_job", "side_job_id"),
        Index("ix_sj_disp_status", "status"),
        Index("ix_sj_disp_admin", "assigned_admin_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    side_job_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("side_jobs.id", ondelete="CASCADE"), nullable=False
    )
    initiator_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    category: Mapped[str] = mapped_column(String(20), nullable=False, default="other")
    description: Mapped[str] = mapped_column(Text, nullable=False)
    evidence_attachments: Mapped[list[int]] = mapped_column(
        ARRAY(Integer), nullable=False, default=list
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="open")
    assigned_admin_id: Mapped[str | None] = mapped_column(
        String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    resolution_outcome: Mapped[str | None] = mapped_column(String(30), nullable=True)
    resolution_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class SideJobConversation(Base):
    """Links a side-job to its chat channel (reuses Channel/ChannelMessage infra)."""

    __tablename__ = "side_job_conversations"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    side_job_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False),
        ForeignKey("side_jobs.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    channel_id: Mapped[int] = mapped_column(Integer, nullable=False)
    admin_added_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow
    )
