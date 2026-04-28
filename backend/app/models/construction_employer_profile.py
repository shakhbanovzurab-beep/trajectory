"""Construction-domain employer profile (extends User 1:1)."""

from datetime import datetime

from sqlalchemy import String, Text, DateTime, JSON, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class ConstructionEmployerProfile(Base):
    __tablename__ = "construction_employer_profile"

    user_id: Mapped[str] = mapped_column(
        String, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True,
    )
    inn: Mapped[str] = mapped_column(String(12), nullable=False, index=True)
    ogrn: Mapped[str | None] = mapped_column(String(15), nullable=True)
    legal_name: Mapped[str | None] = mapped_column(Text, nullable=True)
    brand_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    legal_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    website: Mapped[str | None] = mapped_column(String(200), nullable=True)
    logo_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    company_size: Mapped[str | None] = mapped_column(String(20), nullable=True)
    cities: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    company_type: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    hr_contact: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    decision_maker_contact: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    decision_maker_role: Mapped[str | None] = mapped_column(String(40), nullable=True)
    consent_university_verification: Mapped[bool] = mapped_column(default=False)
    dadata_response: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    verified_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    completed_steps: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow,
    )
