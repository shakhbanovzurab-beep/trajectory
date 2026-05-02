"""Side-jobs assignment models — assignees (group/individual) and applications (intent to participate)."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from sqlalchemy import DateTime, ForeignKey, Index, Numeric, String, Text
from sqlalchemy.dialects.postgresql import INET, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class SideJobAssignee(Base):
    __tablename__ = "side_job_assignees"
    __table_args__ = (
        Index("ix_sja_job", "side_job_id"),
        Index("ix_sja_student", "student_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    side_job_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("side_jobs.id", ondelete="CASCADE"), nullable=False
    )
    student_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    role: Mapped[str | None] = mapped_column(String(100), nullable=True)
    share_pct: Mapped[Decimal | None] = mapped_column(Numeric(5, 2), nullable=True)
    joined_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow
    )
    left_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class SideJobApplication(Base):
    __tablename__ = "side_job_applications"
    __table_args__ = (
        Index("ix_sj_app_job", "side_job_id"),
        Index("ix_sj_app_student", "student_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    side_job_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("side_jobs.id", ondelete="CASCADE"), nullable=False
    )
    student_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    cover_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending")
    ip: Mapped[str | None] = mapped_column(INET, nullable=True)
    user_agent: Mapped[str | None] = mapped_column(Text, nullable=True)
    device_fingerprint: Mapped[str | None] = mapped_column(String(64), nullable=True)
    applied_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
