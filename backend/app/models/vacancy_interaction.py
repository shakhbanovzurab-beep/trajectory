from datetime import datetime

from sqlalchemy import String, Integer, DateTime, ForeignKey, Index
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql import func

from app.database import Base


class VacancyInteraction(Base):
    """Tracks user interactions with vacancies (view, apply, skip, hide)."""
    __tablename__ = "vacancy_interactions"
    __table_args__ = (
        Index("ix_vi_user_id", "user_id"),
        Index("ix_vi_vacancy_id", "vacancy_id"),
        Index("ix_vi_user_action", "user_id", "action"),
        Index("ix_vi_user_vacancy", "user_id", "vacancy_id", "action"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
    )
    vacancy_id: Mapped[str] = mapped_column(
        String, ForeignKey("vacancies.id", ondelete="CASCADE"), nullable=False,
    )
    action: Mapped[str] = mapped_column(String(20), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
