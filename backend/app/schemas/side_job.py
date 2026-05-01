from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field, field_validator


class ToolRequirement(BaseModel):
    tool_slug: str
    min_level: int = Field(ge=1, le=5)
    must: bool = False


class CompensationInfo(BaseModel):
    amount: int | None = None
    currency: str = "RUB"
    note: str | None = None


class SideJobCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(min_length=10, max_length=5000)
    student_id: str | None = None
    documentation_section: str | None = None
    tool_requirements: list[ToolRequirement] = []
    deadline: datetime | None = None
    compensation: CompensationInfo = CompensationInfo()


class SideJobUpdate(BaseModel):
    title: str | None = Field(None, min_length=2, max_length=200)
    description: str | None = Field(None, min_length=10)
    documentation_section: str | None = None
    tool_requirements: list[ToolRequirement] | None = None
    deadline: datetime | None = None
    compensation: CompensationInfo | None = None


class SideJobOut(BaseModel):
    id: str
    employer_id: str
    title: str
    description: str
    addressing_mode: str
    documentation_section: str | None
    tool_requirements: list[dict[str, Any]]
    deadline: datetime | None
    compensation: dict[str, Any]
    status: str
    assigned_student_id: str | None
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class TransitionRequest(BaseModel):
    new_status: str


class InvitationOut(BaseModel):
    id: int
    side_job_id: str
    student_id: str
    status: str
    invited_at: datetime
    responded_at: datetime | None
    expires_at: datetime | None

    class Config:
        from_attributes = True


class HandshakeSignRequest(BaseModel):
    otp_code: str = Field(pattern=r"^\d{6}$")


class HandshakeOut(BaseModel):
    id: int
    side_job_id: str
    party: str
    accepted_at: datetime
    ip: str | None
    terms_version: str
    document_hash: str | None = None
    platform_signature: str | None = None
    signer_name: str | None = None
    signer_email: str | None = None

    @field_validator('ip', mode='before')
    @classmethod
    def coerce_ip(cls, v: object) -> str | None:
        return str(v) if v is not None else None

    class Config:
        from_attributes = True


class BulkActionRequest(BaseModel):
    ids: list[str]
    action: str = Field(pattern="^(cancel|publish|delete)$")


class RatingCreate(BaseModel):
    ratee_id: str
    score: int = Field(ge=1, le=5)
    comment: str | None = Field(None, max_length=1000)


class RatingOut(BaseModel):
    id: int
    side_job_id: str
    rater_id: str
    ratee_id: str
    score: int
    comment: str | None
    created_at: datetime

    class Config:
        from_attributes = True
