"""Track when employers view candidate resumes/profiles."""

from sqlalchemy import Column, String, DateTime, Index
from sqlalchemy.sql import func

from app.database import Base


class ResumeView(Base):
    __tablename__ = "resume_views"

    id = Column(String, primary_key=True, server_default=func.gen_random_uuid())
    candidate_id = Column(String, nullable=False)
    employer_id = Column(String, nullable=False)
    company_name = Column(String(200), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        Index("ix_rv_candidate", "candidate_id"),
        Index("ix_rv_employer_candidate", "employer_id", "candidate_id"),
    )
