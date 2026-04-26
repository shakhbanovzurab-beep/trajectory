"""DTO для откликов."""

from datetime import datetime

from pydantic import BaseModel, Field

from app.models.application import ApplicationStatus


class ApplicationCreate(BaseModel):
    vacancy_id: int
    cover_letter: str = Field(default="", max_length=5000)


class ApplicationStatusUpdate(BaseModel):
    status: ApplicationStatus


class TimelineEntry(BaseModel):
    ts: datetime
    status: ApplicationStatus
    actor_id: int


class ApplicationPublic(BaseModel):
    id: int
    vacancy_id: int
    student_id: int
    cover_letter: str
    status: ApplicationStatus
    timeline: list[TimelineEntry] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime
    student_full_name: str = ""
    student_username: str | None = None
    vacancy_title: str = ""
    vacancy_employer_id: int = 0

    model_config = {"from_attributes": True}
