from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class ChecklistItem(BaseModel):
    text: str
    done: bool = False


class CardCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    description: str | None = None
    column_name: str = "todo"
    checklist: list[ChecklistItem] = []
    deadline: datetime | None = None
    time_estimate_minutes: int | None = Field(None, ge=0)
    documentation_section: str | None = None


class CardUpdate(BaseModel):
    title: str | None = Field(None, min_length=1, max_length=200)
    description: str | None = None
    column_name: str | None = None
    checklist: list[ChecklistItem] | None = None
    deadline: datetime | None = None
    time_estimate_minutes: int | None = Field(None, ge=0)
    time_spent_minutes: int | None = Field(None, ge=0)
    documentation_section: str | None = None


class CardReorder(BaseModel):
    card_id: int
    column_name: str
    before_id: int | None = None
    after_id: int | None = None


class CardOut(BaseModel):
    id: int
    side_job_id: str
    column_name: str
    position: int
    title: str
    description: str | None
    checklist: list[dict[str, Any]]
    deadline: datetime | None
    time_estimate_minutes: int | None
    time_spent_minutes: int
    documentation_section: str | None
    is_primary: bool = False
    assignee_id: str | None = None
    created_by: str
    created_at: datetime
    updated_at: datetime
    files: list[dict[str, Any]] = []
    comments: list[dict[str, Any]] = []

    class Config:
        from_attributes = True


class FileCreate(BaseModel):
    url: str = Field(min_length=1, max_length=2000)
    name: str = Field(min_length=1, max_length=255)


class FileOut(BaseModel):
    id: int
    card_id: int
    version: int
    url: str
    name: str
    uploaded_by: str
    uploaded_at: datetime

    class Config:
        from_attributes = True


class CommentCreate(BaseModel):
    text: str = Field(min_length=1, max_length=5000)


class CommentOut(BaseModel):
    id: int
    card_id: int
    author_id: str
    text: str
    created_at: datetime

    class Config:
        from_attributes = True


class LogEntry(BaseModel):
    id: int
    card_id: int
    actor_id: str
    action: str
    meta: dict[str, Any]
    created_at: datetime

    class Config:
        from_attributes = True
