from datetime import datetime

from sqlalchemy import String, DateTime, ForeignKey, Index, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.sql import func

from app.database import Base


class FavoriteVacancy(Base):
    __tablename__ = "favorite_vacancies"
    __table_args__ = (
        UniqueConstraint("user_id", "vacancy_id", name="uq_fav_user_vacancy"),
        Index("ix_fav_user", "user_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[str] = mapped_column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    vacancy_id: Mapped[str] = mapped_column(String, ForeignKey("vacancies.id", ondelete="CASCADE"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
