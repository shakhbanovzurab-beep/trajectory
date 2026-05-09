"""Internship module — periods, applications, agreements, handshakes, reviews, matching, trajectory."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    JSON,
    CHAR,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import INET, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class InternshipPeriod(Base):
    __tablename__ = "internship_periods"
    __table_args__ = (Index("ix_internship_periods_status", "status"),)

    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="draft")
    pre_start_notified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True,
    )
    created_by_admin_id: Mapped[str | None] = mapped_column(
        String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow,
    )


class InternshipApplication(Base):
    __tablename__ = "internship_applications"
    __table_args__ = (
        UniqueConstraint(
            "period_id", "student_id", "company_user_id", "direction",
            name="uq_internship_application_pair",
        ),
        Index("ix_internship_applications_student", "student_id", "status"),
        Index("ix_internship_applications_company", "company_user_id", "status"),
        Index("ix_internship_applications_period", "period_id"),
    )

    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True)
    period_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False),
        ForeignKey("internship_periods.id", ondelete="CASCADE"),
        nullable=False,
    )
    student_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
    )
    company_user_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
    )
    direction: Mapped[str] = mapped_column(String(20), nullable=False)
    cover_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    payment_kind: Mapped[str] = mapped_column(String(10), nullable=False, default="unpaid")
    payment_amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    currency: Mapped[str] = mapped_column(CHAR(3), nullable=False, default="RUB")
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending")
    rejection_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    applied_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow,
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True,
    )
    ip: Mapped[str | None] = mapped_column(INET, nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(500), nullable=True)


class InternshipAgreement(Base):
    __tablename__ = "internship_agreements"
    __table_args__ = (
        Index("ix_internship_agreements_student", "student_id", "status"),
        Index("ix_internship_agreements_company", "company_user_id", "status"),
        Index("ix_internship_agreements_period", "period_id"),
    )

    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True)
    period_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False),
        ForeignKey("internship_periods.id", ondelete="CASCADE"),
        nullable=False,
    )
    application_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False),
        ForeignKey("internship_applications.id", ondelete="CASCADE"),
        nullable=False,
    )
    student_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
    )
    company_user_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
    )
    payment_kind: Mapped[str] = mapped_column(String(10), nullable=False, default="unpaid")
    payment_amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    currency: Mapped[str] = mapped_column(CHAR(3), nullable=False, default="RUB")
    terms: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    status: Mapped[str] = mapped_column(
        String(30), nullable=False, default="pending_signatures",
    )
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow,
    )


class InternshipHandshake(Base):
    __tablename__ = "internship_handshakes"
    __table_args__ = (
        UniqueConstraint("agreement_id", "party", name="uq_internship_handshake_party"),
        Index("ix_internship_handshakes_agreement", "agreement_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    agreement_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False),
        ForeignKey("internship_agreements.id", ondelete="CASCADE"),
        nullable=False,
    )
    party: Mapped[str] = mapped_column(String(20), nullable=False)
    accepted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow,
    )
    ip: Mapped[str | None] = mapped_column(INET, nullable=True)
    terms_version: Mapped[str] = mapped_column(String(32), nullable=False, default="2.0")
    terms_hash: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    document_hash: Mapped[str | None] = mapped_column(String(64), nullable=True)
    platform_signature: Mapped[str | None] = mapped_column(Text, nullable=True)
    signer_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    signer_email: Mapped[str | None] = mapped_column(String(200), nullable=True)


class InternshipReview(Base):
    __tablename__ = "internship_reviews"
    __table_args__ = (
        UniqueConstraint("agreement_id", "rater_id", name="uq_internship_review_rater"),
        Index("ix_internship_reviews_ratee", "ratee_id"),
        Index("ix_internship_reviews_agreement", "agreement_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    agreement_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False),
        ForeignKey("internship_agreements.id", ondelete="CASCADE"),
        nullable=False,
    )
    rater_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
    )
    ratee_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
    )
    rater_role: Mapped[str] = mapped_column(String(20), nullable=False)
    score: Mapped[int] = mapped_column(Integer, nullable=False)
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    skill_assessment: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow,
    )


class InternshipMatchScore(Base):
    __tablename__ = "internship_match_scores"
    __table_args__ = (
        UniqueConstraint(
            "period_id", "student_id", "company_user_id",
            name="uq_internship_match_triple",
        ),
        Index(
            "ix_internship_match_student_score",
            "period_id", "student_id", "score",
        ),
        Index(
            "ix_internship_match_company_score",
            "period_id", "company_user_id", "score",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    period_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False),
        ForeignKey("internship_periods.id", ondelete="CASCADE"),
        nullable=False,
    )
    student_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
    )
    company_user_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
    )
    score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    features: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    computed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow,
    )


class InternshipMessage(Base):
    __tablename__ = "internship_messages"
    __table_args__ = (
        Index(
            "ix_internship_messages_agreement",
            "agreement_id", "created_at",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    agreement_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False),
        ForeignKey("internship_agreements.id", ondelete="CASCADE"),
        nullable=False,
    )
    author_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
    )
    body: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow,
    )
    read_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True,
    )


class EducationTrajectory(Base):
    __tablename__ = "education_trajectories"
    __table_args__ = (
        Index("ix_education_trajectories_student", "student_id", "generated_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    student_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
    )
    agreement_id: Mapped[str | None] = mapped_column(
        UUID(as_uuid=False),
        ForeignKey("internship_agreements.id", ondelete="SET NULL"),
        nullable=True,
    )
    model: Mapped[str] = mapped_column(String(50), nullable=False, default="deepseek-chat")
    generated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow,
    )
    payload: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    raw_response: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="generated")
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
