from datetime import datetime

from pydantic import BaseModel


class CompanyProfileCreate(BaseModel):
    company_name: str
    description: str | None = None
    website: str | None = None
    industry: str | None = None
    employee_count: str | None = None
    city: str | None = None


class CompanyProfileUpdate(BaseModel):
    company_name: str | None = None
    description: str | None = None
    website: str | None = None
    industry: str | None = None
    employee_count: str | None = None
    city: str | None = None


class CompanyProfileSchema(BaseModel):
    id: int
    user_id: str
    company_name: str
    description: str | None = None
    website: str | None = None
    logo_url: str | None = None
    industry: str | None = None
    employee_count: str | None = None
    city: str | None = None

    model_config = {"from_attributes": True}


class EmployerVacancyCreate(BaseModel):
    title: str
    company: str
    salary_from: int | None = None
    salary_to: int | None = None
    salary_currency: str | None = "RUR"
    experience: str = "noExperience"
    key_skills: list[str] = []
    description: str | None = None
    area: str = ""
    direction: str = "Other"


class EmployerVacancyUpdate(BaseModel):
    title: str | None = None
    company: str | None = None
    salary_from: int | None = None
    salary_to: int | None = None
    salary_currency: str | None = None
    experience: str | None = None
    key_skills: list[str] | None = None
    description: str | None = None
    area: str | None = None
    direction: str | None = None


class InterviewInvitationCreate(BaseModel):
    candidate_id: str
    vacancy_id: str
    message: str | None = None


class InterviewInvitationSchema(BaseModel):
    id: int
    employer_id: str
    candidate_id: str
    vacancy_id: str
    message: str | None = None
    status: str
    initiated_by: str = "employer"
    created_at: str | None = None
    vacancy_title: str | None = None
    company_name: str | None = None
    candidate_name: str | None = None

    model_config = {"from_attributes": True}


class CandidatePreviewSchema(BaseModel):
    id: str
    name: str
    username: str | None = None
    job_title: str | None = None
    location: str | None = None
    skills: list[str] = []
    experience_level: str | None = None
    has_resume: bool = False
    desired_direction: str | None = None
    salary_expectation: str | None = None
    goals: list[str] = []
    side_job_rating_avg: float | None = None
    side_job_rating_count: int = 0


class SideJobReputationReview(BaseModel):
    """One employer review of a student from a completed side-job."""

    score: int
    comment: str | None = None
    job_title: str
    rater_name: str
    created_at: datetime


class ConstructionProfilePublic(BaseModel):
    """Public slice of a student's construction-domain profile."""

    target_roles: list[str] = []
    about_me: str | None = None
    specialized_skills: list[str] = []
    soft_skills: list[str] = []
    languages: list[str] = []
    work_format: list[str] = []
    weekly_load: str | None = None
    pay_expectation: str | None = None


class CandidateDetailSchema(CandidatePreviewSchema):
    resume_text: str | None = None
    resume_filename: str | None = None
    avatar_url: str | None = None
    course: int | None = None
    university: str | None = None
    github: str | None = None
    linkedin: str | None = None
    construction: ConstructionProfilePublic | None = None
    side_job_reviews: list[SideJobReputationReview] = []


class EmployerDashboardSchema(BaseModel):
    total_vacancies: int
    active_vacancies: int
    total_invitations: int
    pending_invitations: int
    accepted_invitations: int
    declined_invitations: int
