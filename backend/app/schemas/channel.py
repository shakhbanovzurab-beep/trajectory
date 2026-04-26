"""DTO для каналов и сообщений в них."""

from datetime import datetime

from pydantic import BaseModel, Field


class ChannelPublic(BaseModel):
    id: int
    slug: str
    name: str
    description: str
    admin_only: bool
    sort_order: int
    icon: str = "hash"
    unread_count: int = 0
    muted: bool = False
    members_count: int = 0
    last_message_preview: str = ""
    last_message_at: datetime | None = None

    model_config = {"from_attributes": True}


class ReactionSummary(BaseModel):
    emoji: str
    count: int
    by_me: bool


class ChannelMessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=5000)
    reply_to_id: int | None = None


class ChannelMessagePublic(BaseModel):
    id: int
    channel_id: int
    sender_id: int
    sender_name: str = ""
    sender_username: str | None = None
    sender_role: str = "student"
    body: str
    message_type: str
    reply_to_id: int | None
    deleted_at: datetime | None = None
    mentions: list[int] = []
    reactions: list[ReactionSummary] = []
    created_at: datetime

    model_config = {"from_attributes": True}


class ChannelMemberPublic(BaseModel):
    id: int
    full_name: str = ""
    username: str | None = None
    role: str
    is_online: bool = False


class ReactionRequest(BaseModel):
    emoji: str = Field(min_length=1, max_length=32)


class MarkReadRequest(BaseModel):
    last_read_message_id: int = Field(ge=0)


class ChannelBanCreate(BaseModel):
    user_id: int = Field(gt=0)
    reason: str = Field(default="", max_length=255)


class ChannelBanPublic(BaseModel):
    id: int
    channel_id: int
    user_id: int
    banned_by: int | None
    reason: str
    created_at: datetime

    model_config = {"from_attributes": True}


class UserSearchResult(BaseModel):
    id: int
    username: str | None
    full_name: str
    avatar_url: str | None = None
