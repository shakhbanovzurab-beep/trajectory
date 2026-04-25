"""Вакансия / кейс на практику от работодателя."""

from datetime import date, datetime
import enum

from sqlalchemy import JSON, Boolean, Date, DateTime, Enum, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class VacancyFormat(str, enum.Enum):
    online = "online"
    office = "office"
    hybrid = "hybrid"


class VacancyStatus(str, enum.Enum):
    draft = "draft"
    published = "published"
    closed = "closed"


class VacancyVisibility(str, enum.Enum):
    own_university = "own_university"
    cross_university = "cross_university"
    public = "public"


class Vacancy(TimestampMixin, Base):
    __tablename__ = "vacancies"

    id: Mapped[int] = mapped_column(primary_key=True)
    employer_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    university_id: Mapped[int | None] = mapped_column(
        ForeignKey("universities.id", ondelete="SET NULL"), nullable=True, index=True
    )
    title: Mapped[str] = mapped_column(String(255))
    description: Mapped[str] = mapped_column(Text, default="")
    tasks: Mapped[str] = mapped_column(Text, default="")
    requirements: Mapped[str] = mapped_column(Text, default="")
    required_skills: Mapped[list] = mapped_column(JSON, default=list)
    paid: Mapped[bool] = mapped_column(Boolean, default=False)
    payment_terms: Mapped[str] = mapped_column(String(255), default="")
    places: Mapped[int] = mapped_column(Integer, default=1)
    format: Mapped[VacancyFormat] = mapped_column(
        Enum(VacancyFormat, name="vacancy_format"), default=VacancyFormat.office
    )
    period_label: Mapped[str] = mapped_column(String(255), default="")
    start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    course_filter: Mapped[list] = mapped_column(JSON, default=list)
    visibility: Mapped[VacancyVisibility] = mapped_column(
        Enum(VacancyVisibility, name="vacancy_visibility"),
        default=VacancyVisibility.own_university,
    )
    status: Mapped[VacancyStatus] = mapped_column(
        Enum(VacancyStatus, name="vacancy_status"), default=VacancyStatus.draft, index=True
    )
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
