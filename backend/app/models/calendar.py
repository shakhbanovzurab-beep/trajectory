from sqlalchemy import Column, Integer, String, Text, DateTime, Boolean, ForeignKey, JSON
from sqlalchemy.sql import func

from app.database import Base


class CalendarEvent(Base):
    __tablename__ = "calendar_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    owner_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(300), nullable=False)
    description = Column(Text, nullable=True)
    start_at = Column(DateTime, nullable=False)
    end_at = Column(DateTime, nullable=False)
    location = Column(String(500), nullable=True)
    color = Column(String(20), default="#2563eb")
    event_type = Column(String(20), default="meeting")  # meeting, interview, task, reminder
    # Meeting link
    meeting_room_id = Column(String(36), nullable=True, unique=True)
    # Participants (list of user IDs or email strings)
    participants = Column(JSON, default=list)
    # Reminders in minutes before
    reminders = Column(JSON, default=lambda: [15])
    is_cancelled = Column(Boolean, default=False)
    # Phase 3: external origin tag (nullable = native Trajectory event)
    external_source = Column(String(30), nullable=True)  # google|microsoft|caldav|...
    # Phase 3: recurrence override — instance id of a parent recurring series
    parent_event_id = Column(
        Integer,
        ForeignKey("calendar_events.id", ondelete="CASCADE"),
        nullable=True,
    )
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())


class MeetingRoom(Base):
    __tablename__ = "meeting_rooms"

    id = Column(String(36), primary_key=True)  # UUID
    event_id = Column(Integer, ForeignKey("calendar_events.id", ondelete="SET NULL"), nullable=True)
    host_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(300), nullable=True)
    is_active = Column(Boolean, default=True)
    is_recording = Column(Boolean, default=False)
    max_participants = Column(Integer, default=50)
    # E2EE: server-generated secret for key derivation (not exposed in URL)
    e2ee_secret = Column(String(64), nullable=True)
    # Participants currently in room
    participant_ids = Column(JSON, default=list)
    # Waiting room
    waiting_ids = Column(JSON, default=list)
    created_at = Column(DateTime, server_default=func.now())
    ended_at = Column(DateTime, nullable=True)
