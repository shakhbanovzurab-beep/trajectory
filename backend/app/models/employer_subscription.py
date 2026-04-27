from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey, Index
from sqlalchemy.sql import func

from app.database import Base


class EmployerSubscription(Base):
    __tablename__ = "employer_subscriptions"
    __table_args__ = (
        Index("ix_esub_employer", "employer_id"),
        Index("ix_esub_status", "status"),
        Index("ix_esub_started", "started_at"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    employer_id = Column(
        String,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )
    plan_name = Column(String(100), nullable=False)
    price_monthly = Column(Float, nullable=False, default=0.0)
    status = Column(String(20), nullable=False, default="trial")
    started_at = Column(DateTime, nullable=False, server_default=func.now())
    cancelled_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
