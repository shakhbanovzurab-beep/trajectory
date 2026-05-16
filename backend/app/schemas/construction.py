"""Pydantic schemas for construction onboarding (student & employer).

Each step has its own schema; the API validates partial updates per step.
Slug validation against catalogues happens in the service layer to keep these
schemas thin and reusable.
"""

from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, Field, field_validator


# ─── Student steps ─────────────────────────────────────────────────


class StudentStep1Contacts(BaseModel):
    full_name: str = Field(min_length=2, max_length=200)
    email: str = Field(min_length=4, max_length=200)
    phone: str = Field(min_length=5, max_length=20)
    telegram: str | None = Field(default=None, max_length=64)
    birth_date: date | None = None
    consent_data_processing: bool


class StudentStep2Education(BaseModel):
    university: str = Field(min_length=2, max_length=200)
    education_level: str = Field(max_length=20)
    course: int = Field(ge=1, le=7)
    is_graduate: bool = False
    direction_program: str = Field(max_length=60)
    gpa: float | None = Field(default=None, ge=0, le=5)

    @field_validator("gpa", mode="before")
    @classmethod
    def _coerce_gpa(cls, v: object) -> object:
        return None if v == "" else v


class StudentStep3CareerGoals(BaseModel):
    target_roles: list[str] = Field(default_factory=list)
    documentation_sections: list[str] = Field(default_factory=list)
    object_types: list[str] = Field(default_factory=list)
    practice_goal: str | None = Field(default=None, max_length=40)
    continue_after_practice: str | None = Field(default=None, max_length=40)
    about_me: str | None = Field(default=None, max_length=1500)


class StudentStep4ToolMatrix(BaseModel):
    """tool_levels: {"revit": 4, "autocad": 5, ...} — only filled tools."""
    tool_levels: dict[str, int] = Field(default_factory=dict)


class StudentStep5SpecializedSkills(BaseModel):
    specialized_skills: list[str] = Field(default_factory=list, max_length=10)
    normative_docs: list[str] = Field(default_factory=list)
    ai_tools: list[str] = Field(default_factory=list)


class StudentStep6Portfolio(BaseModel):
    portfolio_refs: list[dict] = Field(default_factory=list)
    languages: list[dict] = Field(default_factory=list)


class StudentStep7Conditions(BaseModel):
    soft_skills: list[str] = Field(default_factory=list, max_length=5)
    work_format: list[str] = Field(default_factory=list)
    weekly_load: str | None = Field(default=None, max_length=20)
    practice_start: date | None = None
    practice_end: date | None = None
    pay_expectation: str | None = Field(default=None, max_length=40)
    pay_min: int | None = Field(default=None, ge=0)
    travel_ready: str | None = Field(default=None, max_length=20)
    own_laptop: str | None = Field(default=None, max_length=20)


class StudentStep8Notifications(BaseModel):
    notification_channels: list[str] = Field(default_factory=list)
    notification_frequency: str | None = Field(default=None, max_length=20)


# ─── Employer steps ────────────────────────────────────────────────


class EmployerStep1Identity(BaseModel):
    legal_name: str = Field(min_length=2, max_length=500)
    brand_name: str | None = Field(default=None, max_length=200)
    inn: str = Field(min_length=10, max_length=12)
    ogrn: str | None = Field(default=None, max_length=15)
    legal_address: str | None = Field(default=None, max_length=500)
    website: str | None = Field(default=None, max_length=200)
    company_size: str | None = Field(default=None, max_length=20)
    cities: list[str] = Field(default_factory=list)
    company_type: list[str] = Field(default_factory=list)
    description: str = Field(min_length=10, max_length=1500)


class EmployerStep2Contacts(BaseModel):
    hr_contact: dict = Field(default_factory=dict)
    decision_maker_contact: dict = Field(default_factory=dict)
    decision_maker_role: str | None = Field(default=None, max_length=40)
    consent_university_verification: bool


# ─── Output schemas ────────────────────────────────────────────────


class StudentProfileOut(BaseModel):
    user_id: str
    target_roles: list[str]
    documentation_sections: list[str]
    object_types: list[str]
    tool_levels: dict[str, int]
    specialized_skills: list[str]
    normative_docs: list[str]
    completed_steps: list[str]
    updated_at: datetime


class EmployerProfileOut(BaseModel):
    user_id: str
    inn: str
    legal_name: str | None
    brand_name: str | None
    company_size: str | None
    cities: list[str]
    company_type: list[str]
    completed_steps: list[str]
    updated_at: datetime


class INNSuggestion(BaseModel):
    inn: str
    legal_name: str
    ogrn: str | None
    legal_address: str | None
