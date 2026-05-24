"""Side-jobs core models — job, invitation, handshake (НЭП), rating."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from sqlalchemy import CHAR, JSON, DateTime, ForeignKey, Index, Integer, Numeric, String, Text
from sqlalchemy.dialects.postgresql import INET, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class SideJob(Base):
    __tablename__ = "side_jobs"
    __table_args__ = (
        Index("ix_side_jobs_employer", "employer_id"),
        Index("ix_side_jobs_student", "assigned_student_id"),
        Index("ix_side_jobs_status", "status"),
        Index("ix_sj_template", "template"),
        Index("ix_sj_mode", "mode"),
    )

    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True)
    employer_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    template: Mapped[str] = mapped_column(String(20), nullable=False, default="general")
    mode: Mapped[str] = mapped_column(String(20), nullable=False, default="named")
    assignment_kind: Mapped[str] = mapped_column(String(20), nullable=False, default="individual")
    selection_mode: Mapped[str] = mapped_column(String(20), nullable=False, default="first_come")
    payment_rule: Mapped[str] = mapped_column(String(20), nullable=False, default="single_winner")
    winner_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    total_budget: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    currency: Mapped[str] = mapped_column(CHAR(3), nullable=False, default="RUB")
    documentation_section: Mapped[str | None] = mapped_column(String(20), nullable=True)
    tool_requirements: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    submission_requirements: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    deadline: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    compensation: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="DRAFT")
    risk_score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    terms_version: Mapped[str] = mapped_column(String(32), nullable=False, default="2.0")
    assigned_student_id: Mapped[str | None] = mapped_column(
        String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    overdue_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    late_breach_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    student_archived_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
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
    __table_args__ = (Index("ix_side_job_handshakes_job", "side_job_id"),)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    side_job_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("side_jobs.id", ondelete="CASCADE"), nullable=False
    )
    party: Mapped[str] = mapped_column(String(20), nullable=False)
    accepted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow
    )
    ip: Mapped[str | None] = mapped_column(INET, nullable=True)
    terms_version: Mapped[str] = mapped_column(String(32), nullable=False, default="2.0")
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
