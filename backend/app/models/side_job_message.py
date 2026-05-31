"""Private side-job chat messages — fully isolated from community channels."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class SideJobMessage(Base):
    """A confidential message between the parties of a single side-job.

    Access is restricted to the job's employer, its invitee/assignee and
    admins (see ``side_job_service.assert_participant``). Unlike the old
    channel-backed chat, these rows are never exposed through the community
    channel endpoints.
    """

    __tablename__ = "side_job_messages"
    __table_args__ = (Index("ix_side_job_messages_job", "side_job_id", "id"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    side_job_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("side_jobs.id", ondelete="CASCADE"), nullable=False
    )
    sender_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    text: Mapped[str | None] = mapped_column(Text, nullable=True)
    file_url: Mapped[str | None] = mapped_column(String, nullable=True)
    file_name: Mapped[str | None] = mapped_column(String, nullable=True)
    file_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    file_content_type: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow
    )
