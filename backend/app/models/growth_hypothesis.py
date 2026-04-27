"""GrowthHypothesis model — stores growth hypotheses with ICE scoring."""

from sqlalchemy import Boolean, Column, DateTime, Float, Integer, String, Text
from sqlalchemy.sql import func

from app.database import Base


class GrowthHypothesis(Base):
    __tablename__ = "growth_hypotheses"

    id = Column(Integer, primary_key=True, autoincrement=True)
    title = Column(String(500), nullable=False)
    description = Column(Text, nullable=True)
    category = Column(String(100), nullable=False, default="Прочее")
    impact = Column(Integer, nullable=False, default=5)
    confidence = Column(Integer, nullable=False, default=5)
    ease = Column(Integer, nullable=False, default=5)
    ice_score = Column(Float, nullable=False, default=5.0)
    expected_result = Column(Text, nullable=True)
    status = Column(String(50), nullable=False, default="Новая")
    ai_comment = Column(Text, nullable=True)
    is_ai_generated = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime, nullable=False, server_default=func.now())
    updated_at = Column(DateTime, nullable=True, onupdate=func.now())
