"""DTO для вакансий."""

from datetime import date, datetime

from pydantic import BaseModel, Field

from app.models.vacancy import VacancyFormat, VacancyStatus, VacancyVisibility


class VacancyPayload(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    description: str = ""
    tasks: str = ""
    requirements: str = ""
    required_skills: list[str] = Field(default_factory=list, max_length=64)
    paid: bool = False
    payment_terms: str = Field(default="", max_length=255)
    places: int = Field(default=1, ge=1, le=999)
    format: VacancyFormat = VacancyFormat.office
    period_label: str = Field(default="", max_length=255)
    start_date: date | None = None
    end_date: date | None = None
    course_filter: list[int] = Field(default_factory=list, max_length=10)
    visibility: VacancyVisibility = VacancyVisibility.own_university


class VacancyPublic(VacancyPayload):
    id: int
    employer_id: int
    university_id: int | None
    status: VacancyStatus
    published_at: datetime | None
    created_at: datetime
    employer_name: str = ""

    model_config = {"from_attributes": True}
