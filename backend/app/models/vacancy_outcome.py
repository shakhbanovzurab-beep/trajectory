"""Outcome capture for the recommendation pipeline.

Every state-changing event in the application/interview lifecycle writes a row
here so Phase 3 ML training has labelled pairs. Append-only — no updates.
"""

from datetime import datetime

from sqlalchemy import String, Integer, DateTime, JSON, ForeignKey, Index
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql import func

from app.database import Base


class VacancyOutcome(Base):
    __tablename__ = "vacancy_outcome"
    __table_args__ = (
        Index("ix_vacancy_outcome_user_vacancy", "user_id", "vacancy_id"),
        Index("ix_vacancy_outcome_vacancy_event", "vacancy_id", "event"),
        Index("ix_vacancy_outcome_created", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
    )
    vacancy_id: Mapped[str] = mapped_column(
        String, ForeignKey("vacancies.id", ondelete="CASCADE"), nullable=False,
    )
    event: Mapped[str] = mapped_column(String(40), nullable=False)
    actor: Mapped[str] = mapped_column(String(20), nullable=False, default="system")
    meta: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
