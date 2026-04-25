"""DTO для аутентификации."""

from typing import Literal

from pydantic import BaseModel, EmailStr, Field

from app.models.user import UserRole

# Публичная регистрация — только эти роли. Привилегированные роли
# (admin/moderator/superadmin) выдаются через отдельный admin-эндпоинт.
PublicRegistrationRole = Literal["student", "employer"]


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=1, max_length=255)
    role: PublicRegistrationRole = "student"
    username: str | None = None
    university_slug: str | None = None


class LoginRequest(BaseModel):
    # Принимаем email или @username — единое текстовое поле, разруливаем на сервисе.
    login: str = Field(min_length=1, max_length=255)
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ForgotPasswordResponse(BaseModel):
    message: str
    dev_token: str | None = None


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=20, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class UserPublic(BaseModel):
    id: int
    email: EmailStr
    username: str | None
    full_name: str
    role: UserRole
    university_id: int | None
    onboarding_completed: bool
    is_email_verified: bool
    avatar_url: str

    model_config = {"from_attributes": True}
