from pgvector.sqlalchemy import Vector
from sqlalchemy import Column, String, DateTime, Text, Boolean, JSON
from sqlalchemy.sql import func

from app.database import Base

EMBED_DIM = 384


class User(Base):
    __tablename__ = "users"

    id = Column(String, primary_key=True)
    email = Column(String, unique=True, nullable=False, index=True)
    hashed_password = Column(String, nullable=True)
    name = Column(String, nullable=False)
    is_verified = Column(Boolean, default=False)
    is_admin = Column(Boolean, default=False, nullable=False)
    is_employer = Column(Boolean, default=False, nullable=False)
    is_blocked = Column(Boolean, default=False, nullable=False)
    verification_code = Column(String, nullable=True)
    location = Column(String, nullable=True)
    job_title = Column(String, nullable=True)
    github = Column(String, nullable=True)
    linkedin = Column(String, nullable=True)
    avatar_url = Column(Text, nullable=True)
    resume_text = Column(Text, nullable=True)
    resume_filename = Column(String, nullable=True)
    resume_data = Column(Text, nullable=True)
    resume_content_type = Column(String, nullable=True)
    resume_s3_key = Column(String, nullable=True)
    onboarding = Column(JSON, nullable=True)
    embedding = Column(Vector(EMBED_DIM), nullable=True)
    recommended_vacancy_ids = Column(JSON, nullable=True, default=list)
    username = Column(String(30), nullable=True, unique=True, index=True)
    oauth_provider = Column(String, nullable=True)
    oauth_id = Column(String, nullable=True)
    subscription_plan = Column(String(10), nullable=False, server_default="free")
    pro_until = Column(DateTime, nullable=True)
    email_order_updates = Column(Boolean, nullable=False, server_default="true")
    terms_accepted_at = Column(DateTime(timezone=True), nullable=True)
    terms_version = Column(String(32), nullable=True)
    privacy_accepted_at = Column(DateTime(timezone=True), nullable=True)
    privacy_version = Column(String(32), nullable=True)
    pd_consent_accepted_at = Column(DateTime(timezone=True), nullable=True)
    pd_consent_version = Column(String(32), nullable=True)
    marketing_consent_accepted_at = Column(DateTime(timezone=True), nullable=True)
    marketing_consent_version = Column(String(32), nullable=True)
    portfolio_consent_at = Column(DateTime(timezone=True), nullable=True)
    portfolio_bucket_id = Column(String(64), nullable=True)
    portfolio_bucket_name = Column(String(63), nullable=True)
    portfolio_access_key = Column(String(128), nullable=True)
    portfolio_secret_key = Column(String(255), nullable=True)
    portfolio_subdomain = Column(String(253), nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
