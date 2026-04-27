from pydantic import BaseModel


class VacancySchema(BaseModel):
    id: str
    title: str
    company: str
    employer_id: str | None = None
    employer_url: str | None = None
    employer_logo: str | None = None
    salary_from: int | None
    salary_to: int | None
    salary_currency: str | None = None
    salary_period: str | None = None
    experience: str
    key_skills: list[str]
    area: str
    published_at: str
    url: str
    direction: str
    source: str = "hh"
    hr_contact_url: str | None = None

    model_config = {"from_attributes": True}


class VacancyDetailSchema(VacancySchema):
    description: str | None = None
    title_en: str | None = None
    description_en: str | None = None
    company_description: str | None = None
    company_website: str | None = None
    company_industry: str | None = None
    company_city: str | None = None
    company_employee_count: str | None = None


class VacancyListResponse(BaseModel):
    data: list[VacancySchema]
    total: int
