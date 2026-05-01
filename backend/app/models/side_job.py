from __future__ import annotations

from datetime import datetime
from sqlalchemy import String, Text, JSON, DateTime, ForeignKey, Index
from sqlalchemy.dialects.postgresql import UUID, INET
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class SideJob(Base):
    __tablename__ = "side_jobs"
    __table_args__ = (
        Index("ix_side_jobs_employer", "employer_id"),
        Index("ix_side_jobs_student", "assigned_student_id"),
        Index("ix_side_jobs_status", "status"),
    )

    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True)
    employer_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    addressing_mode: Mapped[str] = mapped_column(String(20), nullable=False, default="named")
    documentation_section: Mapped[str | None] = mapped_column(String(20), nullable=True)
    tool_requirements: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    compensation: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="DRAFT")
    assigned_student_id: Mapped[str | None] = mapped_column(
        String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow
    )


class SideJobInvitation(Base):
    __tablename__ = "side_job_invitations"
    __table_args__ = (
        Index("ix_side_job_invitations_job", "side_job_id"),
        Index("ix_side_job_invitations_student", "student_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    side_job_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("side_jobs.id", ondelete="CASCADE"), nullable=False
    )
    student_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending")
    invited_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow
    )
    responded_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    expires_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class SideJobHandshake(Base):
    __tablename__ = "side_job_handshakes"
    __table_args__ = (
        Index("ix_side_job_handshakes_job", "side_job_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    side_job_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("side_jobs.id", ondelete="CASCADE"), nullable=False
    )
    party: Mapped[str] = mapped_column(String(20), nullable=False)
    accepted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow
    )
    ip: Mapped[str | None] = mapped_column(INET, nullable=True)
    terms_version: Mapped[str] = mapped_column(String(32), nullable=False, default="1.0")
    terms_hash: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    document_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    platform_signature: Mapped[str | None] = mapped_column(Text, nullable=True)
    signer_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    signer_email: Mapped[str | None] = mapped_column(String(200), nullable=True)


class SideJobRating(Base):
    __tablename__ = "side_job_ratings"
    __table_args__ = (
        Index("ix_side_job_ratings_job", "side_job_id"),
        Index("ix_side_job_ratings_ratee", "ratee_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    side_job_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("side_jobs.id", ondelete="CASCADE"), nullable=False
    )
    rater_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    ratee_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    score: Mapped[int] = mapped_column(nullable=False)
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow
    )
