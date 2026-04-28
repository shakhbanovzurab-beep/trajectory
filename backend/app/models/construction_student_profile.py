"""Construction-domain student profile (extends User 1:1)."""

from datetime import datetime

from sqlalchemy import String, Text, DateTime, JSON, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class ConstructionStudentProfile(Base):
    __tablename__ = "construction_student_profile"

    user_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True,
    )
    target_roles: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    documentation_sections: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    object_types: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    practice_goal: Mapped[str | None] = mapped_column(String(40), nullable=True)
    continue_after_practice: Mapped[str | None] = mapped_column(String(40), nullable=True)
    about_me: Mapped[str | None] = mapped_column(Text, nullable=True)
    tool_levels: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    specialized_skills: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    normative_docs: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    ai_tools: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    languages: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    portfolio_refs: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    soft_skills: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    work_format: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    weekly_load: Mapped[str | None] = mapped_column(String(20), nullable=True)
    practice_start: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    practice_end: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    pay_expectation: Mapped[str | None] = mapped_column(String(40), nullable=True)
    pay_min: Mapped[int | None] = mapped_column(nullable=True)
    travel_ready: Mapped[str | None] = mapped_column(String(20), nullable=True)
    own_laptop: Mapped[str | None] = mapped_column(String(20), nullable=True)
    notification_channels: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    completed_steps: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow,
    )
