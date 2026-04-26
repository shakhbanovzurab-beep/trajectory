"""Mailgun primary provider (RU/EU/US регион через MAILGUN_REGION)."""

from __future__ import annotations

import httpx

from app.services.email.base import (
    EmailDeliveryError,
    EmailEnvelope,
    EmailPermanentError,
    EmailProvider,
    EmailReceipt,
)
from app.services.http_client import shared_async_client


class MailgunEmailProvider(EmailProvider):
    provider_key = "mailgun"

    def __init__(self, *, api_key: str, domain: str, region: str = "eu") -> None:
        self._api_key = api_key
        self._domain = domain
        self._base = (
            "https://api.eu.mailgun.net/v3"
            if region == "eu"
            else "https://api.mailgun.net/v3"
        )

    async def send(self, envelope: EmailEnvelope) -> EmailReceipt:
        if not self._api_key or not self._domain:
            raise EmailPermanentError("Mailgun не настроен")
        url = f"{self._base}/{self._domain}/messages"
        data = _form_fields(envelope)
        http = shared_async_client()
        resp = await http.post(url, data=data, auth=("api", self._api_key))
        return _parse_response(resp)


def _form_fields(envelope: EmailEnvelope) -> list[tuple[str, str]]:
    fields: list[tuple[str, str]] = [
        ("from", envelope.from_email or "noreply@traektoria.ru"),
        ("subject", envelope.subject),
        ("text", envelope.text),
        ("html", envelope.html),
    ]
    for addr in envelope.to:
        fields.append(("to", addr))
    if envelope.reply_to:
        fields.append(("h:Reply-To", envelope.reply_to))
    for header, value in envelope.headers.items():
        fields.append((f"h:{header}", value))
    return fields


def _parse_response(resp: httpx.Response) -> EmailReceipt:
    if 200 <= resp.status_code < 300:
        body = _safe_json(resp)
        return EmailReceipt(provider="mailgun", message_id=body.get("id"), raw=body)
    if resp.status_code in (400, 401, 403, 404):
        raise EmailPermanentError(f"mailgun {resp.status_code}: {resp.text[:200]}")
    raise EmailDeliveryError(f"mailgun {resp.status_code}: {resp.text[:200]}")


def _safe_json(resp: httpx.Response) -> dict:
    try:
        return resp.json()
    except (ValueError, TypeError):
        return {}
