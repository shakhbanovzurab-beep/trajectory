from sqlalchemy import String, Integer
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class SkillRelationship(Base):
    __tablename__ = "skill_relationships"

    skill_a: Mapped[str] = mapped_column(String, primary_key=True)
    skill_b: Mapped[str] = mapped_column(String, primary_key=True)
    co_occurrence_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
