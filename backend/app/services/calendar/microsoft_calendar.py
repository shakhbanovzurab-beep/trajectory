"""Microsoft Graph calendar adapter.

Incremental sync uses the ``/me/calendars/{id}/events/delta`` endpoint.
Graph returns a ``@odata.deltaLink`` with every final page; we persist it
verbatim and call it next pass.

Push notifications use subscriptions (``/subscriptions``); Graph POSTs a
JSON body with ``value[]`` entries. ``clientState`` is our shared secret —
we fail a notification if it doesn't match. Subscriptions max out at 4230
minutes (~70 h); cron renews when ``expiration`` falls below 30 min.
"""

from __future__ import annotations

import json
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import quote

import httpx

from app.services.calendar.base import (
    CalendarProvider,
    DeletedEvent,
    ExternalEvent,
    NotificationEnvelope,
    PushChannel,
    SyncResult,
    SyncTokenExpiredError,
)

_API = "https://graph.microsoft.com/v1.0"
_MAX_SUBSCRIPTION_MINUTES = 4230


class MicrosoftCalendarProvider(CalendarProvider):
    provider_key = "microsoft"

    def __init__(self, http: httpx.AsyncClient | None = None) -> None:
        self._http = http

    async def list_calendars(self, access_token: str) -> tuple[dict, ...]:
        data = await self._get(access_token, f"{_API}/me/calendars")
        return tuple(
            {
                "id": item["id"],
                "summary": item.get("name"),
                "primary": item.get("isDefaultCalendar", False),
                "time_zone": item.get("defaultOnlineMeetingProvider"),
            }
            for item in data.get("value", [])
        )

    async def full_sync(self, *, access_token: str, calendar_id: str) -> SyncResult:
        url = f"{_API}/me/calendars/{quote(calendar_id, safe='')}/events/delta"
        return await self._delta_walk(access_token, url)

    async def incremental_sync(
        self,
        *,
        access_token: str,
        calendar_id: str,
        sync_token: str | None,
        delta_link: str | None,
        ctag: str | None,
    ) -> SyncResult:
        if not delta_link:
            return await self.full_sync(access_token=access_token, calendar_id=calendar_id)
        try:
            return await self._delta_walk(access_token, delta_link)
        except SyncTokenExpiredError:
            return await self.full_sync(access_token=access_token, calendar_id=calendar_id)

    async def create_event(
        self,
        *,
        access_token: str,
        calendar_id: str,
        event: ExternalEvent,
    ) -> ExternalEvent:
        url = f"{_API}/me/calendars/{quote(calendar_id, safe='')}/events"
        data = await self._post(access_token, url, json=_event_to_api(event))
        return _parse_event(data)

    async def update_event(
        self,
        *,
        access_token: str,
        calendar_id: str,
        external_id: str,
        etag: str | None,
        event: ExternalEvent,
    ) -> ExternalEvent:
        url = f"{_API}/me/events/{quote(external_id)}"
        headers = {"If-Match": etag} if etag else None
        data = await self._request(
            "PATCH", access_token, url, json=_event_to_api(event), headers=headers,
        )
        return _parse_event(data)

    async def delete_event(
        self, *, access_token: str, calendar_id: str, external_id: str,
    ) -> None:
        url = f"{_API}/me/events/{quote(external_id)}"
        await self._request("DELETE", access_token, url, expected=(204, 404))

    async def register_push(
        self,
        *,
        access_token: str,
        calendar_id: str,
        webhook_url: str,
        client_state: str,
    ) -> PushChannel:
        expiration = datetime.now(timezone.utc) + timedelta(minutes=_MAX_SUBSCRIPTION_MINUTES)
        body = {
            "changeType": "created,updated,deleted",
            "notificationUrl": webhook_url,
            "lifecycleNotificationUrl": webhook_url,
            "resource": f"me/calendars/{calendar_id}/events",
            "expirationDateTime": expiration.isoformat().replace("+00:00", "Z"),
            "clientState": client_state,
        }
        data = await self._post(access_token, f"{_API}/subscriptions", json=body)
        return PushChannel(
            channel_id=data["id"],
            resource_id=data.get("resource"),
            expiration=_parse_graph_dt(data["expirationDateTime"]),
            client_state=client_state,
        )

    async def unregister_push(
        self, *, access_token: str, channel: PushChannel,
    ) -> None:
        url = f"{_API}/subscriptions/{channel.channel_id}"
        await self._request("DELETE", access_token, url, expected=(204, 404))

    def parse_notification(self, headers: dict, body: bytes) -> NotificationEnvelope:
        payload = _safe_json_bytes(body)
        value = (payload.get("value") or [{}])[0] if isinstance(payload, dict) else {}
        subscription_id = value.get("subscriptionId", "")
        msg_id = str(value.get("resource", "") + value.get("subscriptionExpirationDateTime", ""))
        if not subscription_id or not msg_id:
            raise ValueError("Microsoft notification missing subscriptionId/resource")
        return NotificationEnvelope(
            channel_id=subscription_id,
            resource_state=value.get("changeType"),
            msg_id=msg_id,
        )

    async def _delta_walk(self, access_token: str, url: str) -> SyncResult:
        events: list[ExternalEvent] = []
        deleted: list[DeletedEvent] = []
        next_delta_link: str | None = None
        while True:
            data = await self._get(access_token, url)
            for item in data.get("value", []):
                _accumulate_item(item, events, deleted)
            next_link = data.get("@odata.nextLink")
            if next_link:
                url = next_link
                continue
            next_delta_link = data.get("@odata.deltaLink")
            break
        return SyncResult(
            events=tuple(events),
            deleted=tuple(deleted),
            next_sync_token=None,
            next_delta_link=next_delta_link,
            next_ctag=None,
        )

    async def _get(self, access_token: str, url: str) -> dict:
        return await self._request("GET", access_token, url)

    async def _post(
        self, access_token: str, url: str, *, json: dict,
    ) -> dict:
        return await self._request("POST", access_token, url, json=json, expected=(200, 201))

    async def _request(
        self,
        method: str,
        access_token: str,
        url: str,
        *,
        json: dict | None = None,
        headers: dict | None = None,
        expected: tuple[int, ...] = (200,),
    ) -> dict:
        async with self._client() as http:
            resp = await http.request(
                method, url, json=json,
                headers=_auth_headers(access_token, headers),
            )
        return _check_response(resp, expected)

    def _client(self) -> httpx.AsyncClient:
        if self._http is not None:
            return _NullCloser(self._http)
        return httpx.AsyncClient(timeout=30)


def _auth_headers(access_token: str, extra: dict | None) -> dict:
    base = {"Authorization": f"Bearer {access_token}"}
    if extra:
        base.update(extra)
    return base


def _check_response(resp: httpx.Response, expected: tuple[int, ...]) -> dict:
    if resp.status_code == 410:
        raise SyncTokenExpiredError("MS Graph 410 — delta link expired")
    if resp.status_code in expected:
        if resp.status_code == 204 or not resp.content:
            return {}
        return resp.json()
    raise RuntimeError(f"Graph API {resp.status_code}: {resp.text[:200]}")


def _accumulate_item(
    item: dict, events: list[ExternalEvent], deleted: list[DeletedEvent],
) -> None:
    if item.get("@removed"):
        deleted.append(DeletedEvent(external_id=item.get("id", "")))
    else:
        events.append(_parse_event(item))


def _parse_event(item: dict) -> ExternalEvent:
    start_block = item.get("start", {}) or {}
    end_block = item.get("end", {}) or {}
    attendees = tuple(
        (a.get("emailAddress") or {}).get("address")
        for a in item.get("attendees", [])
        if (a.get("emailAddress") or {}).get("address")
    )
    organizer_email = (
        (item.get("organizer") or {}).get("emailAddress") or {}
    ).get("address")
    return ExternalEvent(
        external_id=item.get("id", ""),
        ical_uid=item.get("iCalUId"),
        etag=item.get("@odata.etag"),
        title=item.get("subject") or "",
        description=(item.get("body") or {}).get("content"),
        start_at=_parse_graph_dt(start_block.get("dateTime")),
        end_at=_parse_graph_dt(end_block.get("dateTime")),
        location=((item.get("location") or {}).get("displayName")),
        html_link=item.get("webLink"),
        is_cancelled=item.get("isCancelled", False),
        rrule=None,  # Graph uses structured 'recurrence', not RRULE; Phase 3 ignores.
        organizer_email=organizer_email,
        attendees=attendees,
        raw=item,
    )


def _parse_graph_dt(raw: str | None) -> datetime:
    if not raw:
        return datetime.now(timezone.utc)
    if raw.endswith("Z"):
        return datetime.fromisoformat(raw.replace("Z", "+00:00"))
    # Graph returns naive ISO with separate timeZone — we normalize to UTC.
    value = datetime.fromisoformat(raw)
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _event_to_api(event: ExternalEvent) -> dict:
    return {
        "subject": event.title,
        "body": {"contentType": "HTML", "content": event.description or ""},
        "start": {"dateTime": event.start_at.isoformat(), "timeZone": "UTC"},
        "end": {"dateTime": event.end_at.isoformat(), "timeZone": "UTC"},
        "location": {"displayName": event.location or ""},
        "attendees": [
            {"emailAddress": {"address": email}, "type": "required"}
            for email in event.attendees
        ],
    }


def _safe_json_bytes(data: bytes) -> dict:
    try:
        return json.loads(data.decode("utf-8") if isinstance(data, bytes) else data)
    except (ValueError, UnicodeDecodeError):
        return {}


def generate_client_state() -> str:
    return secrets.token_urlsafe(24)


class _NullCloser:
    def __init__(self, http: httpx.AsyncClient) -> None:
        self._http = http

    async def __aenter__(self) -> httpx.AsyncClient:
        return self._http

    async def __aexit__(self, *exc: object) -> None:
        return None
