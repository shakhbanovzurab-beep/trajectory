"""ORM-модели проекта."""

from app.models.application import Application, ApplicationStatus
from app.models.auth_refresh import AuthRefreshToken
from app.models.base import Base, TimestampMixin
from app.models.channel import Channel
from app.models.channel_ban import ChannelBan
from app.models.channel_message import (
    ChannelMessage,
    ChannelMessageReaction,
    ChannelMute,
    ChannelRead,
)
from app.models.direct_message import DirectMessage
from app.models.direct_message_reaction import DirectMessageReaction
from app.models.direct_thread import DirectThread
from app.models.email_verification import EmailVerificationCode
from app.models.employer_profile import EmployerProfile
from app.models.oauth_account import OAuthAccount
from app.models.password_reset import PasswordResetToken
from app.models.student_profile import StudentProfile
from app.models.tenant_bucket import TenantBucket
from app.models.university import University
from app.models.user import User, UserRole
from app.models.vacancy import Vacancy, VacancyFormat, VacancyStatus, VacancyVisibility

__all__ = [
    "Application",
    "ApplicationStatus",
    "AuthRefreshToken",
    "Base",
    "Channel",
    "ChannelBan",
    "ChannelMessage",
    "ChannelMessageReaction",
    "ChannelMute",
    "ChannelRead",
    "DirectMessage",
    "DirectMessageReaction",
    "DirectThread",
    "EmailVerificationCode",
    "EmployerProfile",
    "OAuthAccount",
    "PasswordResetToken",
    "StudentProfile",
    "TenantBucket",
    "TimestampMixin",
    "University",
    "User",
    "UserRole",
    "Vacancy",
    "VacancyFormat",
    "VacancyStatus",
    "VacancyVisibility",
]
