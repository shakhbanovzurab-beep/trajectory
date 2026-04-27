"""Google Calendar v3 adapter.

Incremental sync is powered by ``syncToken``: we persist it after every
pass, and Google rejects it with 410 Gone when it expires (a few weeks of
inactivity). Callers react to :class:`SyncTokenExpiredError` by falling back
to full_sync.

Push delivery uses the Calendar "watch" channel — Google POSTs an empty
body with headers ``X-Goog-Channel-Id`` / ``X-Goog-Channel-Token`` /
``X-Goog-Resource-State`` / ``X-Goog-Message-Number``. We dedup by
``(channel_id, message_number)``.
"""

from __future__ import annotations

import secrets
import uuid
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

_API = "https://www.googleapis.com/calendar/v3"
_DEFAULT_PAGE_SIZE = 250
_WATCH_TTL_SECONDS = 604_800  # 7 days (Google's max)


class GoogleCalendarProvider(CalendarProvider):
    provider_key = "google"

    def __init__(self, http: httpx.AsyncClient | None = None) -> None:
        self._http = http

    async def list_calendars(self, access_token: str) -> tuple[dict, ...]:
        data = await self._get(
            access_token, f"{_API}/users/me/calendarList", params={"minAccessRole": "writer"},
        )
        return tuple(
            {
                "id": item["id"],
                "summary": item.get("summary"),
                "primary": item.get("primary", False),
                "time_zone": item.get("timeZone"),
            }
            for item in data.get("items", [])
        )

    async def full_sync(self, *, access_token: str, calendar_id: str) -> SyncResult:
        return await self._list_events(
            access_token, calendar_id, params={"maxResults": _DEFAULT_PAGE_SIZE},
        )

    async def incremental_sync(
        self,
        *,
        access_token: str,
        calendar_id: str,
        sync_token: str | None,
        delta_link: str | None,  # unused for Google
        ctag: str | None,  # unused for Google
    ) -> SyncResult:
        if not sync_token:
            return await self.full_sync(access_token=access_token, calendar_id=calendar_id)
        try:
            return await self._list_events(
                access_token, calendar_id, params={"syncToken": sync_token},
            )
        except SyncTokenExpiredError:
            return await self.full_sync(access_token=access_token, calendar_id=calendar_id)

    async def create_event(
        self,
        *,
        access_token: str,
        calendar_id: str,
        event: ExternalEvent,
    ) -> ExternalEvent:
        body = _event_to_api(event)
        data = await self._post(
            access_token,
            f"{_API}/calendars/{quote(calendar_id, safe='')}/events",
            json=body,
        )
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
        headers = {"If-Match": etag} if etag else None
        data = await self._request(
            "PATCH",
            access_token,
            f"{_API}/calendars/{quote(calendar_id, safe='')}/events/{quote(external_id)}",
            json=_event_to_api(event),
            headers=headers,
        )
        return _parse_event(data)

    async def delete_event(
        self, *, access_token: str, calendar_id: str, external_id: str,
    ) -> None:
        await self._request(
            "DELETE",
            access_token,
            f"{_API}/calendars/{quote(calendar_id, safe='')}/events/{quote(external_id)}",
            expected=(204, 410),
        )

    async def register_push(
        self,
        *,
        access_token: str,
        calendar_id: str,
        webhook_url: str,
        client_state: str,
    ) -> PushChannel:
        channel_id = str(uuid.uuid4())
        expiration_ms = int(
            (datetime.now(timezone.utc) + timedelta(seconds=_WATCH_TTL_SECONDS)).timestamp() * 1000,
        )
        body = {
            "id": channel_id,
            "type": "web_hook",
            "address": webhook_url,
            "token": client_state,
            "expiration": expiration_ms,
        }
        data = await self._post(
            access_token,
            f"{_API}/calendars/{quote(calendar_id, safe='')}/events/watch",
            json=body,
        )
        return PushChannel(
            channel_id=data.get("id", channel_id),
            resource_id=data.get("resourceId"),
            expiration=_expiration_to_dt(data.get("expiration"), fallback_ms=expiration_ms),
            client_state=client_state,
        )

    async def unregister_push(
        self, *, access_token: str, channel: PushChannel,
    ) -> None:
        await self._post(
            access_token,
            f"{_API}/channels/stop",
            json={"id": channel.channel_id, "resourceId": channel.resource_id},
            expected=(204, 404),
        )

    def parse_notification(self, headers: dict, body: bytes) -> NotificationEnvelope:
        channel_id = headers.get("X-Goog-Channel-Id") or headers.get("x-goog-channel-id") or ""
        msg_number = (
            headers.get("X-Goog-Message-Number") or headers.get("x-goog-message-number") or ""
        )
        resource_state = (
            headers.get("X-Goog-Resource-State") or headers.get("x-goog-resource-state")
        )
        if not channel_id or not msg_number:
            raise ValueError("Google notification missing channel headers")
        return NotificationEnvelope(
            channel_id=channel_id,
            resource_state=resource_state,
            msg_id=str(msg_number),
        )

    async def _list_events(
        self, access_token: str, calendar_id: str, params: dict,
    ) -> SyncResult:
        url = f"{_API}/calendars/{quote(calendar_id, safe='')}/events"
        events: list[ExternalEvent] = []
        deleted: list[DeletedEvent] = []
        next_sync_token: str | None = None
        paged = dict(params)
        paged.setdefault("showDeleted", "true")
        paged.setdefault("singleEvents", "false")
        while True:
            data = await self._get(access_token, url, params=paged)
            for item in data.get("items", []):
                _accumulate_item(item, events, deleted)
            next_page = data.get("nextPageToken")
            if next_page:
                paged = {"pageToken": next_page}
                continue
            next_sync_token = data.get("nextSyncToken")
            break
        return SyncResult(
            events=tuple(events),
            deleted=tuple(deleted),
            next_sync_token=next_sync_token,
            next_delta_link=None,
            next_ctag=None,
        )

    async def _get(
        self, access_token: str, url: str, *, params: dict | None = None,
    ) -> dict:
        return await self._request("GET", access_token, url, params=params)

    async def _post(
        self, access_token: str, url: str, *, json: dict, expected: tuple[int, ...] = (200,),
    ) -> dict:
        return await self._request("POST", access_token, url, json=json, expected=expected)

    async def _request(
        self,
        method: str,
        access_token: str,
        url: str,
        *,
        params: dict | None = None,
        json: dict | None = None,
        headers: dict | None = None,
        expected: tuple[int, ...] = (200,),
    ) -> dict:
        async with self._client() as http:
            resp = await http.request(
                method, url, params=params, json=json,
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
        raise SyncTokenExpiredError("Google returned 410 — sync_token expired")
    if resp.status_code in expected:
        if resp.status_code in (204, 404) or not resp.content:
            return {}
        return resp.json()
    raise RuntimeError(f"Google API {resp.status_code}: {resp.text[:200]}")


def _accumulate_item(
    item: dict, events: list[ExternalEvent], deleted: list[DeletedEvent],
) -> None:
    if item.get("status") == "cancelled" and "start" not in item:
        deleted.append(DeletedEvent(external_id=item["id"]))
    else:
        events.append(_parse_event(item))


def _parse_event(item: dict) -> ExternalEvent:
    start_at = _parse_dt(item.get("start", {}))
    end_at = _parse_dt(item.get("end", {}))
    organizer = item.get("organizer", {}) or {}
    attendees = tuple(
        a.get("email") for a in item.get("attendees", []) if a.get("email")
    )
    rrule = _extract_rrule(item.get("recurrence"))
    return ExternalEvent(
        external_id=item["id"],
        ical_uid=item.get("iCalUID"),
        etag=item.get("etag"),
        title=item.get("summary", ""),
        description=item.get("description"),
        start_at=start_at,
        end_at=end_at,
        location=item.get("location"),
        html_link=item.get("htmlLink"),
        is_cancelled=item.get("status") == "cancelled",
        rrule=rrule,
        organizer_email=organizer.get("email"),
        attendees=attendees,
        raw=item,
    )


def _parse_dt(block: dict) -> datetime:
    if "dateTime" in block:
        return datetime.fromisoformat(block["dateTime"].replace("Z", "+00:00"))
    if "date" in block:
        return datetime.fromisoformat(block["date"]).replace(tzinfo=timezone.utc)
    raise ValueError(f"Unrecognised Google start/end block: {block!r}")


def _extract_rrule(recurrence: list[str] | None) -> str | None:
    if not recurrence:
        return None
    for rule in recurrence:
        if rule.startswith("RRULE:"):
            return rule[len("RRULE:"):]
    return None


def _event_to_api(event: ExternalEvent) -> dict:
    body: dict = {
        "summary": event.title,
        "description": event.description,
        "location": event.location,
        "start": _dt_to_api(event.start_at),
        "end": _dt_to_api(event.end_at),
    }
    if event.rrule:
        body["recurrence"] = [f"RRULE:{event.rrule}"]
    if event.attendees:
        body["attendees"] = [{"email": email} for email in event.attendees]
    if event.ical_uid:
        body["iCalUID"] = event.ical_uid
    return body


def _dt_to_api(dt: datetime) -> dict:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return {"dateTime": dt.isoformat(), "timeZone": "UTC"}


def _expiration_to_dt(raw: str | int | None, *, fallback_ms: int) -> datetime:
    value = int(raw) if raw else fallback_ms
    return datetime.fromtimestamp(value / 1000, tz=timezone.utc)


def generate_client_state() -> str:
    """Random ``client_state`` token to verify push notifications belong to us."""
    return secrets.token_urlsafe(24)


class _NullCloser:
    def __init__(self, http: httpx.AsyncClient) -> None:
        self._http = http

    async def __aenter__(self) -> httpx.AsyncClient:
        return self._http

    async def __aexit__(self, *exc: object) -> None:
        return None
