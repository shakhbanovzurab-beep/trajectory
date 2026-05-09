"""Pydantic schemas for the internship module."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field


class PeriodCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    starts_at: datetime
    ends_at: datetime
    status: str = Field("draft")


class PeriodUpdate(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=200)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    status: str | None = None


class PeriodOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str
    starts_at: datetime
    ends_at: datetime
    status: str
    pre_start_notified_at: datetime | None = None
    created_at: datetime


class ApplicationCreate(BaseModel):
    counterparty_id: str
    direction: str
    cover_note: str | None = None
    payment_kind: str = "unpaid"
    payment_amount: Decimal | None = None


class ApplicationReject(BaseModel):
    rejection_reason: str = Field(..., min_length=3, max_length=2000)


class ApplicationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    period_id: str
    student_id: str
    company_user_id: str
    direction: str
    cover_note: str | None
    payment_kind: str
    payment_amount: Decimal | None
    currency: str
    status: str
    rejection_reason: str | None
    applied_at: datetime
    reviewed_at: datetime | None
    counterparty_name: str | None = None
    counterparty_avatar_url: str | None = None
    counterparty_id: str | None = None


class HandshakeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    agreement_id: str
    party: str
    accepted_at: datetime
    document_hash: str | None
    platform_signature: str | None
    signer_name: str | None
    signer_email: str | None


class HandshakeSignRequest(BaseModel):
    otp_code: str = Field(..., min_length=6, max_length=6)


class AgreementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    period_id: str
    application_id: str
    student_id: str
    company_user_id: str
    payment_kind: str
    payment_amount: Decimal | None
    currency: str
    terms: dict
    status: str
    starts_at: datetime
    ends_at: datetime
    completed_at: datetime | None


class ReviewCreate(BaseModel):
    score: int = Field(..., ge=1, le=5)
    comment: str | None = Field(None, max_length=4000)
    skill_assessment: dict | None = None


class ReviewOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    agreement_id: str
    rater_id: str
    ratee_id: str
    rater_role: str
    score: int
    comment: str | None
    skill_assessment: dict | None
    created_at: datetime


class CompanyCard(BaseModel):
    user_id: str
    name: str
    legal_name: str | None
    inn: str | None
    industry: str | None
    company_size: str | None
    description: str | None
    logo_url: str | None = None
    avg_rating: float | None
    review_count: int
    match_score: float | None = None
    paid_offer: bool = False
    payment_amount: Decimal | None = None
    application_status: str | None = None


class CompanyDetail(CompanyCard):
    ogrn: str | None
    brand_name: str | None = None
    legal_address: str | None
    website: str | None
    cities: list[str]
    company_type: list[str]
    hr_contact: dict = {}
    decision_maker_contact: dict = {}
    decision_maker_role: str | None = None
    verified_at: str | None = None
    onboarding: dict | None
    reviews: list[ReviewOut]


class StudentCard(BaseModel):
    user_id: str
    name: str
    avatar_url: str | None = None
    university: str | None
    course: int | None
    target_roles: list[str]
    specialized_skills: list[str]
    soft_skills: list[str]
    pay_min: int | None
    match_score: float | None = None
    invitation_status: str | None = None
    application_status: str | None = None
    gpa: float | None = None


class StudentDetail(StudentCard):
    documentation_sections: list[str]
    object_types: list[str]
    tool_levels: dict
    languages: list[str]
    work_format: list[str]
    normative_docs: list[str] = []
    ai_tools: list[str] = []
    practice_goal: str | None = None
    continue_after_practice: str | None = None
    about_me: str | None = None
    weekly_load: str | None = None
    pay_expectation: str | None = None
    travel_ready: str | None = None
    own_laptop: str | None = None
    portfolio_refs: list[dict] = []
    gpa: float | None = None
    direction_program: str | None = None
    onboarding: dict | None


class TrajectoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    student_id: str
    agreement_id: str | None
    model: str
    generated_at: datetime
    payload: dict
    status: str
    error: str | None
