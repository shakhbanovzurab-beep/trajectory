"""DTO для DM-чата."""

from datetime import datetime

from pydantic import BaseModel, Field

from app.schemas.channel import ReactionRequest, ReactionSummary

DmReactionRequest = ReactionRequest


class ThreadOpenRequest(BaseModel):
    peer_id: int
    application_id: int | None = None


class MessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=5000)
    reply_to_id: int | None = None


class MessagePublic(BaseModel):
    id: int
    thread_id: int
    sender_id: int
    body: str
    is_read: bool
    read_at: datetime | None
    reply_to_id: int | None = None
    deleted_at: datetime | None = None
    created_at: datetime
    mentions: list[int] = []
    reactions: list[ReactionSummary] = []

    model_config = {"from_attributes": True}


class ThreadPublic(BaseModel):
    id: int
    peer_id: int
    peer_name: str = ""
    peer_username: str | None = None
    application_id: int | None
    last_message_at: datetime | None
    unread_count: int = 0
    created_at: datetime
