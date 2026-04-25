"""ORM-модели проекта."""

from app.models.auth_refresh import AuthRefreshToken
from app.models.base import Base, TimestampMixin
from app.models.employer_profile import EmployerProfile
from app.models.oauth_account import OAuthAccount
from app.models.student_profile import StudentProfile
from app.models.university import University
from app.models.user import User, UserRole

__all__ = [
    "AuthRefreshToken",
    "Base",
    "EmployerProfile",
    "OAuthAccount",
    "StudentProfile",
    "TimestampMixin",
    "University",
    "User",
    "UserRole",
]
