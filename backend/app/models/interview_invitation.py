from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey, Boolean
from sqlalchemy.sql import func

from app.database import Base


class InterviewInvitation(Base):
    __tablename__ = "interview_invitations"

    id = Column(Integer, primary_key=True, autoincrement=True)
    employer_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    candidate_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    vacancy_id = Column(String, ForeignKey("vacancies.id", ondelete="CASCADE"), nullable=False)
    message = Column(Text, nullable=True)
    status = Column(String(20), nullable=False, default="pending")
    initiated_by = Column(String(20), nullable=False, default="employer")  # "employer" or "candidate"
    meeting_room_id = Column(String, nullable=True)
    scheduled_at = Column(DateTime, nullable=True)
    scheduled_end = Column(DateTime, nullable=True)
    # Phase 4: workflow v2 links
    calendar_event_id = Column(
        Integer, ForeignKey("calendar_events.id", ondelete="SET NULL"), nullable=True,
    )
    video_provider = Column(String(30), nullable=True)
    video_meeting_id = Column(String(255), nullable=True)
    video_join_url = Column(Text, nullable=True)
    video_host_url = Column(Text, nullable=True)
    email_message_id = Column(String(255), nullable=True)
    reminder_state = Column(String(20), nullable=True)  # none|scheduled|sent_24h|sent_1h|complete
    cancelled_at = Column(DateTime, nullable=True)
    cancelled_reason = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())


class Message(Base):
    __tablename__ = "messages"

    id = Column(Integer, primary_key=True, autoincrement=True)
    invitation_id = Column(Integer, ForeignKey("interview_invitations.id", ondelete="CASCADE"), nullable=False)
    sender_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    text = Column(Text, nullable=False)
    is_read = Column(Boolean, default=False)
    created_at = Column(DateTime, server_default=func.now())
