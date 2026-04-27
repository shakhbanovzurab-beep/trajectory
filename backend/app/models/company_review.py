from sqlalchemy import Column, Integer, String, DateTime, Float, Boolean, JSON
from sqlalchemy.sql import func

from app.database import Base


class CompanyReview(Base):
    __tablename__ = "company_reviews"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String, nullable=False, index=True)
    company_name = Column(String(300), nullable=False, index=True)
    company_name_normalized = Column(String(300), nullable=False, index=True)
    job_title = Column(String(200), nullable=False)
    answers = Column(JSON, nullable=False)  # [{question, answer, score}]
    metrics = Column(JSON, nullable=True)  # {salary, bonus, satisfaction, culture, growth, wlb, meeting_hours}
    quality_score = Column(Float, default=0.0)  # AI-assessed overall quality 0-100
    is_valid = Column(Boolean, default=True)  # AI determined adequate
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
