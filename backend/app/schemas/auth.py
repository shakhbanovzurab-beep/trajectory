from datetime import datetime

from pydantic import BaseModel, field_validator


def _validate_password(v: str) -> str:
    if len(v) < 8:
        raise ValueError("Пароль должен быть минимум 8 символов")
    if not any(c.isalpha() for c in v):
        raise ValueError("Пароль должен содержать хотя бы одну букву")
    if not any(c.isdigit() for c in v):
        raise ValueError("Пароль должен содержать хотя бы одну цифру")
    return v


class RegisterRequest(BaseModel):
    email: str
    password: str
    name: str
    is_employer: bool = False
    username: str | None = None
    accept_terms: bool
    accept_privacy: bool
    accept_pd_processing: bool
    accept_marketing: bool = False
    captcha_token: str | None = None

    @field_validator("password")
    @classmethod
    def check_password(cls, v: str) -> str:
        return _validate_password(v)

    @field_validator("accept_terms", "accept_privacy", "accept_pd_processing")
    @classmethod
    def must_accept(cls, v: bool) -> bool:
        if not v:
            raise ValueError("Необходимо принять документы для регистрации")
        return v


class LoginRequest(BaseModel):
    email: str
    password: str
    captcha_token: str | None = None


class VerifyRequest(BaseModel):
    email: str
    code: str


class ResendCodeRequest(BaseModel):
    email: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    refresh_token: str | None = None


class RefreshRequest(BaseModel):
    refresh_token: str


class RegisterResponse(BaseModel):
    email: str
    message: str = "Verification code sent"
    code: str | None = None


class UserResponse(BaseModel):
    id: str
    email: str
    name: str
    username: str | None = None
    location: str | None = None
    job_title: str | None = None
    github: str | None = None
    linkedin: str | None = None
    resume_filename: str | None = None
    avatar_url: str | None = None
    onboarding: dict | None = None
    onboarding_domain: str | None = None
    university: str | None = None
    course: int | None = None
    phone: str | None = None
    telegram: str | None = None
    is_verified: bool = True
    is_admin: bool = False
    is_employer: bool = False
    subscription_plan: str = "free"
    pro_until: datetime | None = None
    oauth_provider: str | None = None
    pro_free: bool = False


class UserUpdateRequest(BaseModel):
    name: str | None = None
    username: str | None = None
    location: str | None = None
    job_title: str | None = None
    github: str | None = None
    linkedin: str | None = None


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str

    @field_validator("new_password")
    @classmethod
    def check_password(cls, v: str) -> str:
        return _validate_password(v)


class DeleteAccountRequest(BaseModel):
    password: str


class HHCallbackRequest(BaseModel):
    code: str
    accept_marketing: bool = False


class HHImportResumeRequest(BaseModel):
    resume_id: str


class TelegramAuthRequest(BaseModel):
    id: int
    first_name: str
    last_name: str | None = None
    username: str | None = None
    photo_url: str | None = None
    auth_date: int
    hash: str
    accept_marketing: bool = False


class ForgotPasswordRequest(BaseModel):
    email: str


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str

    @field_validator("new_password")
    @classmethod
    def check_password(cls, v: str) -> str:
        return _validate_password(v)


class OnboardingRequest(BaseModel):
    current_role: str | None = None
    experience_level: str | None = None
    desired_direction: str | None = None
    goals: list[str] | None = None
    pain_points: list[str] | None = None
    salary_expectation: str | None = None
    preferred_format: str | None = None
