"""DTO для профилей студентов и работодателей."""

from pydantic import BaseModel, Field


class UniversityPublic(BaseModel):
    id: int
    slug: str
    name: str
    city: str

    class Config:
        from_attributes = True


class StudentProfilePayload(BaseModel):
    faculty: str = Field(default="", max_length=255)
    program: str = Field(default="", max_length=255)
    course: int | None = Field(default=None, ge=1, le=6)
    gpa: float | None = Field(default=None, ge=0, le=5)
    bio: str = ""
    goals: str = ""
    direction: str = Field(default="", max_length=255)
    skills: list[str] = Field(default_factory=list, max_length=64)
    portfolio_links: list[str] = Field(default_factory=list, max_length=32)
    portfolio_files: list[str] = Field(default_factory=list, max_length=32)
    video_url: str = Field(default="", max_length=512)


class StudentProfilePublic(StudentProfilePayload):
    user_id: int

    class Config:
        from_attributes = True


class EmployerProfilePayload(BaseModel):
    company_name: str = Field(min_length=1, max_length=255)
    inn: str = Field(default="", max_length=32)
    industry: str = Field(default="", max_length=128)
    size: str = Field(default="", max_length=32)
    logo_url: str = Field(default="", max_length=512)
    website: str = Field(default="", max_length=255)
    description: str = ""
    contact_person: str = Field(default="", max_length=255)
    contact_phone: str = Field(default="", max_length=64)


class EmployerProfilePublic(EmployerProfilePayload):
    user_id: int
    verified: bool

    class Config:
        from_attributes = True


class OnboardingComplete(BaseModel):
    university_slug: str | None = None
