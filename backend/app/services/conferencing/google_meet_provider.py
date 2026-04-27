"""Google Meet — created as a side-effect of a Calendar event.

Meet links are not provisioned through a standalone API: you POST an event
to Calendar with ``conferenceDataVersion=1`` and ``conferenceData.createRequest``,
and Google returns a ``hangoutLink`` in the response. This adapter does that
directly so the orchestrator can ask for Meet without knowing about the
quirk.
"""

from __future__ import annotations

import uuid
from urllib.parse import quote

import httpx

from app.services.conferencing.base import (
    ConferencingProvider,
    MeetingArtifact,
    MeetingRequest,
)

_API = "https://www.googleapis.com/calendar/v3"


class GoogleMeetConferencingProvider(ConferencingProvider):
    provider_key = "google_meet"
    requires_oauth = True

    def __init__(
        self,
        calendar_id: str = "primary",
        http: httpx.AsyncClient | None = None,
    ) -> None:
        self._calendar_id = calendar_id
        self._http = http

    async def create_meeting(
        self,
        *,
        request: MeetingRequest,
        access_token: str | None = None,
    ) -> MeetingArtifact:
        if not access_token:
            raise RuntimeError("Google Meet requires an OAuth access token")
        body = _build_event_body(request)
        url = (
            f"{_API}/calendars/{quote(self._calendar_id, safe='')}/events"
            "?conferenceDataVersion=1"
        )
        data = await self._request("POST", url, access_token, json=body)
        conference = data.get("conferenceData") or {}
        entry_points = conference.get("entryPoints") or []
        join_url = data.get("hangoutLink") or _first_entry(entry_points)
        return MeetingArtifact(
            provider=self.provider_key,
            meeting_id=data["id"],
            join_url=join_url or "",
            host_url=join_url,
            password=None,
            recording_policy=None,
            extra={"event_id": data["id"], "calendar_id": self._calendar_id},
        )

    async def cancel_meeting(
        self,
        *,
        meeting_id: str,
        access_token: str | None = None,
    ) -> None:
        if not access_token:
            return
        url = (
            f"{_API}/calendars/{quote(self._calendar_id, safe='')}"
            f"/events/{quote(meeting_id)}"
        )
        await self._request("DELETE", url, access_token, expected=(204, 404, 410))

    async def _request(
        self,
        method: str,
        url: str,
        access_token: str,
        *,
        json: dict | None = None,
        expected: tuple[int, ...] = (200,),
    ) -> dict:
        async with self._client() as http:
            resp = await http.request(
                method,
                url,
                json=json,
                headers={"Authorization": f"Bearer {access_token}"},
            )
        if resp.status_code in expected:
            if resp.status_code in (204, 404, 410) or not resp.content:
                return {}
            return resp.json()
        raise RuntimeError(f"Meet {method} {resp.status_code}: {resp.text[:200]}")

    def _client(self) -> httpx.AsyncClient:
        if self._http is not None:
            return _NullCloser(self._http)
        return httpx.AsyncClient(timeout=20)


def _build_event_body(request: MeetingRequest) -> dict:
    return {
        "summary": request.topic,
        "start": {"dateTime": request.start_at.isoformat(), "timeZone": "UTC"},
        "end": {"dateTime": request.end_at.isoformat(), "timeZone": "UTC"},
        "attendees": [{"email": email} for email in request.attendees],
        "conferenceData": {
            "createRequest": {
                "requestId": str(uuid.uuid4()),
                "conferenceSolutionKey": {"type": "hangoutsMeet"},
            },
        },
    }


def _first_entry(entry_points: list[dict]) -> str | None:
    for ep in entry_points:
        if ep.get("entryPointType") == "video" and ep.get("uri"):
            return ep["uri"]
    return None


class _NullCloser:
    def __init__(self, http: httpx.AsyncClient) -> None:
        self._http = http

    async def __aenter__(self) -> httpx.AsyncClient:
        return self._http

    async def __aexit__(self, *exc: object) -> None:
        return None
