from datetime import datetime

from sqlalchemy import String, DateTime, ForeignKey, Index
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql import func

from app.database import Base


class RecommendationFeedback(Base):
    """Explicit like/dislike on a recommended vacancy (Stage-1 negative/positive
    feedback signal for the recsys ranker)."""

    __tablename__ = "recommendation_feedback"
    __table_args__ = (
        Index("ix_recfb_user", "user_id"),
        Index("ix_recfb_vacancy", "vacancy_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    vacancy_id: Mapped[str] = mapped_column(String, ForeignKey("vacancies.id", ondelete="CASCADE"), nullable=False)
    signal: Mapped[str] = mapped_column(String(10), nullable=False)  # like | dislike
    source: Mapped[str] = mapped_column(String(20), nullable=False, default="recommendations")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
