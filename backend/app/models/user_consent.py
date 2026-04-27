from sqlalchemy import Column, String, DateTime, Integer, ForeignKey
from sqlalchemy.sql import func

from app.database import Base


class UserConsent(Base):
    """Audit log of explicit consents given by users (152-FZ evidence)."""

    __tablename__ = "user_consents"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(
        String,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    document_type = Column(String(32), nullable=False)
    document_version = Column(String(32), nullable=False)
    accepted_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    ip_address = Column(String(45), nullable=True)
    user_agent = Column(String(512), nullable=True)
