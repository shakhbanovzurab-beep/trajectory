from pydantic import BaseModel


class AdminDashboardResponse(BaseModel):
    total_users: int
    new_users_week: int
    new_users_month: int
    active_users_7d: int
    total_vacancies: int
    archived_vacancies: int
    parser_status: dict
    user_growth: list[dict]


class AdminUserItem(BaseModel):
    id: str
    email: str
    name: str
    username: str | None = None
    is_verified: bool
    is_blocked: bool
    is_admin: bool
    is_employer: bool
    location: str | None = None
    job_title: str | None = None
    resume_filename: str | None = None
    onboarding: dict | None = None
    created_at: str | None = None
    updated_at: str | None = None


class AdminUserListResponse(BaseModel):
    data: list[AdminUserItem]
    total: int


class AdminUserUpdateRequest(BaseModel):
    is_blocked: bool | None = None
    is_verified: bool | None = None
    is_employer: bool | None = None
    name: str | None = None


class AdminVacancyItem(BaseModel):
    id: str
    title: str
    company: str
    salary_from: int | None = None
    salary_to: int | None = None
    experience: str
    area: str
    direction: str
    published_at: str | None = None
    url: str
    archived: bool
    key_skills: list[str] = []
    source: str = "hh"
    hr_contact_url: str | None = None
    moderation_status: str = "approved"
    expires_at: str | None = None


class AdminVacancyListResponse(BaseModel):
    data: list[AdminVacancyItem]
    total: int


class AdminPendingVacancyItem(AdminVacancyItem):
    raw_text: str | None = None
    forward_from: str | None = None


class AdminPendingVacancyListResponse(BaseModel):
    data: list[AdminPendingVacancyItem]
    total: int


class ModerateVacancyRequest(BaseModel):
    action: str  # "approve" | "reject"


class AdminVacancyUpdateRequest(BaseModel):
    title: str | None = None
    company: str | None = None
    direction: str | None = None
    archived: bool | None = None
    hr_contact_url: str | None = None


class AdminCreateVacancyRequest(BaseModel):
    title: str
    company: str
    description: str = ""
    salary_from: int | None = None
    salary_to: int | None = None
    experience: str = "noExperience"
    area: str = ""
    direction: str = "Other"
    key_skills: list[str] = []
    hr_contact_url: str = ""


class BulkArchiveRequest(BaseModel):
    vacancy_ids: list[str]
    archive: bool


class SystemSettingsResponse(BaseModel):
    smtp_configured: bool
    smtp_host: str
    smtp_port: int
    deepseek_configured: bool
    hh_token_configured: bool
    parse_interval_hours: int
    database_host: str
