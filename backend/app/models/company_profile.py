from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey
from sqlalchemy.sql import func

from app.database import Base


class CompanyProfile(Base):
    __tablename__ = "company_profiles"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    company_name = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    website = Column(String, nullable=True)
    logo_url = Column(String, nullable=True)
    industry = Column(String(100), nullable=True)
    employee_count = Column(String(50), nullable=True)
    city = Column(String(100), nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())

    # Timeweb Cloud per-company S3 storage
    company_slug = Column(String(63), nullable=True, unique=True)
    tw_bucket_id = Column(String(64), nullable=True)
    tw_bucket_name = Column(String(63), nullable=True)
    tw_access_key = Column(String(128), nullable=True)
    tw_secret_key = Column(String(128), nullable=True)
    tw_subdomain = Column(String(253), nullable=True)
    tw_endpoint = Column(String(512), nullable=True)
