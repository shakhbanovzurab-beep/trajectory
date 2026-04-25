"""Email-провайдеры (Mailgun primary, SMTP fallback)."""

from app.services.email.base import (
    EmailDeliveryError,
    EmailEnvelope,
    EmailPermanentError,
    EmailProvider,
    EmailReceipt,
)

__all__ = [
    "EmailDeliveryError",
    "EmailEnvelope",
    "EmailPermanentError",
    "EmailProvider",
    "EmailReceipt",
]
