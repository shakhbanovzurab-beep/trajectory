from sqlalchemy import Column, Integer, String, DateTime, JSON, ForeignKey, Index
from sqlalchemy.sql import func

from app.database import Base


class UserEventLog(Base):
    __tablename__ = "user_event_log"
    __table_args__ = (
        Index("ix_uel_user_id", "user_id"),
        Index("ix_uel_event_type", "event_type"),
        Index("ix_uel_created_at", "created_at"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(
        String,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=True,
    )
    event_type = Column(String(50), nullable=False)
    event_data = Column(JSON, nullable=True)
    session_id = Column(String(64), nullable=True)
    created_at = Column(DateTime, server_default=func.now())
