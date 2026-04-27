from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import String, Integer, Text, Boolean, DateTime, JSON, ForeignKey, Index
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base

EMBED_DIM = 384


class Vacancy(Base):
    __tablename__ = "vacancies"
    __table_args__ = (
        Index("ix_vacancy_archived_published", "archived", "published_at"),
        Index("ix_vacancy_direction", "direction"),
        Index("ix_vacancy_experience", "experience"),
        Index("ix_vacancy_area", "area"),
        Index("ix_vacancy_created_at", "created_at"),
        Index("ix_vacancy_archived_direction", "archived", "direction"),
        Index("ix_vacancy_salary_from", "salary_from"),
        Index("ix_vacancy_salary_to", "salary_to"),
        Index("ix_vacancy_moderation_expires", "moderation_status", "expires_at", "archived"),
    )

    id: Mapped[str] = mapped_column(String, primary_key=True)
    title: Mapped[str] = mapped_column(String, nullable=False)
    company: Mapped[str] = mapped_column(String, nullable=False)
    employer_id: Mapped[str | None] = mapped_column(String, nullable=True)
    employer_url: Mapped[str | None] = mapped_column(String, nullable=True)
    employer_logo: Mapped[str | None] = mapped_column(String, nullable=True)
    source: Mapped[str] = mapped_column(String(20), nullable=False, default="hh")
    created_by: Mapped[str | None] = mapped_column(String, ForeignKey("users.id"), nullable=True)
    salary_from: Mapped[int | None] = mapped_column(Integer, nullable=True)
    salary_to: Mapped[int | None] = mapped_column(Integer, nullable=True)
    salary_currency: Mapped[str | None] = mapped_column(String(10), nullable=True)
    salary_gross: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    salary_period: Mapped[str | None] = mapped_column(String(20), nullable=True)
    experience: Mapped[str] = mapped_column(String(50), nullable=False, default="noExperience")
    key_skills: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    area: Mapped[str] = mapped_column(String, nullable=False, default="")
    published_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    url: Mapped[str] = mapped_column(String, nullable=False)
    direction: Mapped[str] = mapped_column(String(100), nullable=False, default="Other")
    title_en: Mapped[str | None] = mapped_column(String, nullable=True)
    description_en: Mapped[str | None] = mapped_column(Text, nullable=True)
    hr_contact_url: Mapped[str | None] = mapped_column(String, nullable=True)
    embedding = mapped_column(Vector(EMBED_DIM), nullable=True)
    archived: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    moderation_status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="approved"
    )
    expires_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, default=datetime.utcnow, onupdate=datetime.utcnow
    )
