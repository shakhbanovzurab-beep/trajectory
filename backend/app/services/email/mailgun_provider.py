"""Mailgun transactional email provider (EU region by default).

Uses the v3 messages endpoint via multipart-form ``/messages``. Attachments
(ICS invites) ride as additional ``attachment`` fields. Deliverability tags
propagate via headers so the Mailgun dashboard and our own tracking
(``email_delivery_events``) agree on message identity.
"""

from __future__ import annotations

import httpx

from app.services.email.base import (
    EmailDeliveryError,
    EmailEnvelope,
    EmailPermanentError,
    EmailProvider,
    EmailReceipt,
)


class MailgunEmailProvider(EmailProvider):
    provider_key = "mailgun"

    def __init__(
        self,
        *,
        api_key: str,
        domain: str,
        region: str = "eu",
        http: httpx.AsyncClient | None = None,
    ) -> None:
        self._api_key = api_key
        self._domain = domain
        self._base = (
            "https://api.eu.mailgun.net/v3" if region == "eu"
            else "https://api.mailgun.net/v3"
        )
        self._http = http

    async def send(self, envelope: EmailEnvelope) -> EmailReceipt:
        if not self._api_key or not self._domain:
            raise EmailPermanentError("Mailgun not configured")
        url = f"{self._base}/{self._domain}/messages"
        data = _form_fields(envelope)
        files = _form_attachments(envelope)
        async with self._client() as http:
            resp = await http.post(url, data=data, files=files, auth=("api", self._api_key))
        return _parse_response(resp)

    def _client(self) -> httpx.AsyncClient:
        if self._http is not None:
            return _NullCloser(self._http)
        return httpx.AsyncClient(timeout=30)


def _form_fields(envelope: EmailEnvelope) -> list[tuple[str, str]]:
    fields: list[tuple[str, str]] = [
        ("from", envelope.from_email or "noreply@x-trajectory.ru"),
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


def _form_attachments(envelope: EmailEnvelope) -> list[tuple[str, tuple]]:
    files: list[tuple[str, tuple]] = []
    for att in envelope.attachments:
        files.append(("attachment", (att.filename, att.data, att.content_type)))
    return files


def _parse_response(resp: httpx.Response) -> EmailReceipt:
    if 200 <= resp.status_code < 300:
        body = _safe_json(resp)
        return EmailReceipt(
            provider="mailgun", message_id=body.get("id"), raw=body,
        )
    if resp.status_code in (400, 401, 403, 404):
        raise EmailPermanentError(f"mailgun {resp.status_code}: {resp.text[:200]}")
    raise EmailDeliveryError(f"mailgun {resp.status_code}: {resp.text[:200]}")


def _safe_json(resp: httpx.Response) -> dict:
    try:
        return resp.json()
    except Exception:  # noqa: BLE001
        return {}


class _NullCloser:
    def __init__(self, http: httpx.AsyncClient) -> None:
        self._http = http

    async def __aenter__(self) -> httpx.AsyncClient:
        return self._http

    async def __aexit__(self, *exc: object) -> None:
        return None
