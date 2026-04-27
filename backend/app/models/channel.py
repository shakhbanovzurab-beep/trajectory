from sqlalchemy import Column, Integer, String, Text, DateTime, Boolean, ForeignKey, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.sql import func

from app.database import Base


class Channel(Base):
    __tablename__ = "channels"

    id = Column(Integer, primary_key=True, autoincrement=True)
    slug = Column(String(50), unique=True, nullable=False)
    name = Column(String(100), nullable=False)
    description = Column(Text, nullable=True)
    admin_only = Column(Boolean, default=False, nullable=False)
    sort_order = Column(Integer, default=100, nullable=False)
    pinned_message = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now())


class ChannelMessage(Base):
    __tablename__ = "channel_messages"

    id = Column(Integer, primary_key=True, autoincrement=True)
    channel_id = Column(Integer, ForeignKey("channels.id", ondelete="CASCADE"), nullable=False)
    sender_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    text = Column(Text, nullable=True)
    # message_type: "text" (default), "voice", "video_note"
    message_type = Column(String(20), default="text", nullable=False)
    file_url = Column(String, nullable=True)
    file_name = Column(String, nullable=True)
    file_size = Column(Integer, nullable=True)
    file_content_type = Column(String, nullable=True)
    # Voice/video specific fields
    duration = Column(Integer, nullable=True)  # seconds
    waveform_data = Column(Text, nullable=True)  # JSON array of amplitudes
    thumbnail_url = Column(String, nullable=True)  # S3 key for video note thumbnail
    transcription = Column(Text, nullable=True)  # Whisper transcription
    reply_to_id = Column(Integer, ForeignKey("channel_messages.id", ondelete="SET NULL"), nullable=True)
    sender_name_override = Column(String(100), nullable=True)  # For bot messages
    mentions = Column(JSONB, nullable=False, default=list, server_default="[]")
    visible_only_to_user_id = Column(String, nullable=True, index=True)
    created_at = Column(DateTime, server_default=func.now())


class ChannelMessageReaction(Base):
    __tablename__ = "channel_message_reactions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    message_id = Column(Integer, ForeignKey("channel_messages.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    emoji = Column(String(32), nullable=False)
    created_at = Column(DateTime, server_default=func.now())

    __table_args__ = (UniqueConstraint("message_id", "user_id", "emoji", name="uq_reaction_per_user"),)


class ChannelBan(Base):
    __tablename__ = "channel_bans"

    id = Column(Integer, primary_key=True, autoincrement=True)
    channel_id = Column(Integer, ForeignKey("channels.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    reason = Column(Text, nullable=True)
    banned_by = Column(String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, server_default=func.now())

    __table_args__ = (UniqueConstraint("channel_id", "user_id", name="uq_channel_ban"),)


class ScheduledBroadcast(Base):
    __tablename__ = "scheduled_broadcasts"

    id = Column(Integer, primary_key=True, autoincrement=True)
    channel_id = Column(Integer, ForeignKey("channels.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(200), nullable=False)
    scheduled_at = Column(DateTime, nullable=False)
    created_at = Column(DateTime, server_default=func.now())


class BroadcastBlock(Base):
    __tablename__ = "broadcast_blocks"

    id = Column(Integer, primary_key=True, autoincrement=True)
    channel_id = Column(Integer, ForeignKey("channels.id", ondelete="CASCADE"), nullable=False)
    blocked_by = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    reason = Column(String(500), nullable=True)
    created_at = Column(DateTime, server_default=func.now())


class ChannelMute(Base):
    __tablename__ = "channel_mutes"

    id = Column(Integer, primary_key=True, autoincrement=True)
    channel_id = Column(Integer, ForeignKey("channels.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime, server_default=func.now())

    __table_args__ = (UniqueConstraint("channel_id", "user_id", name="uq_channel_mute"),)


class BroadcastSession(Base):
    __tablename__ = "broadcast_sessions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    channel_id = Column(Integer, ForeignKey("channels.id", ondelete="CASCADE"), nullable=False)
    host_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(200), nullable=False)
    status = Column(String(20), nullable=False, default="live")
    source_type = Column(String(20), nullable=False, default="device")
    livekit_room_name = Column(String(100), nullable=False)
    ingress_id = Column(String(100), nullable=True)
    rtmp_url = Column(String, nullable=True)
    stream_key = Column(String(100), nullable=True)
    viewer_count = Column(Integer, default=0, nullable=False)
    peak_viewers = Column(Integer, default=0, nullable=False)
    started_at = Column(DateTime, nullable=False, server_default=func.now())
    ended_at = Column(DateTime, nullable=True)
    recording_egress_id = Column(String(100), nullable=True)
    recording_url = Column(String, nullable=True)
    created_at = Column(DateTime, server_default=func.now())


class ChannelAdmin(Base):
    __tablename__ = "channel_admins"

    id = Column(Integer, primary_key=True, autoincrement=True)
    channel_id = Column(Integer, ForeignKey("channels.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    granted_by = Column(String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime, server_default=func.now())

    __table_args__ = (UniqueConstraint("channel_id", "user_id", name="uq_channel_admin"),)


class ChannelRead(Base):
    __tablename__ = "channel_reads"

    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    channel_id = Column(Integer, ForeignKey("channels.id", ondelete="CASCADE"), primary_key=True)
    last_read_message_id = Column(Integer, nullable=True)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())


class PollVote(Base):
    __tablename__ = "poll_votes"

    id = Column(Integer, primary_key=True, autoincrement=True)
    message_id = Column(Integer, nullable=False, index=True)
    user_id = Column(String, nullable=False)
    option_index = Column(Integer, nullable=False)
    created_at = Column(DateTime, server_default=func.now())

    __table_args__ = (
        UniqueConstraint("message_id", "user_id", "option_index", name="uq_poll_vote"),
    )
