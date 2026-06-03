"""Profile-driven «Моя траектория» — versioned skill-graph snapshots.

Each generation produces a new immutable version. Exactly one version per
student is ``active``; previous ones are ``archived``. The full roadmap graph
(nodes/edges/stages/projects/career_outcome) lives in ``payload``; earned XP per
node is tracked in ``xp_snapshot`` and carried forward across PATCH updates.
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    JSON,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class StudentTrajectory(Base):
    __tablename__ = "student_trajectories"
    __table_args__ = (
        Index("ix_student_trajectories_student_status", "student_id", "status"),
        UniqueConstraint(
            "student_id", "group_id", "version",
            name="uq_student_trajectory_version",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    group_id: Mapped[str] = mapped_column(UUID(as_uuid=False), nullable=False)
    student_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    based_on_version: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="active")
    change_type: Mapped[str] = mapped_column(
        String(20), nullable=False, default="FULL_REBUILD",
    )
    target_role: Mapped[str | None] = mapped_column(String(120), nullable=True)
    profile_hash: Mapped[str] = mapped_column(String(64), nullable=False, default="")
    model: Mapped[str] = mapped_column(
        String(50), nullable=False, default="deepseek-chat",
    )
    payload: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    xp_snapshot: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    skills_snapshot: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    raw_response: Mapped[str | None] = mapped_column(Text, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=datetime.utcnow,
    )
