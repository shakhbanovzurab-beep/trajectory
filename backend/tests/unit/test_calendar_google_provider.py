"""Google Calendar adapter — notification parsing, event (de)serialization."""

from __future__ import annotations

from datetime import datetime, timezone

import httpx
import pytest
import respx

from app.services.calendar.base import (
    ExternalEvent,
    SyncTokenExpiredError,
)
from app.services.calendar.google_calendar import GoogleCalendarProvider

_CAL_ID = "primary"


def test_parse_notification_requires_channel_and_message():
    provider = GoogleCalendarProvider()
    envelope = provider.parse_notification(
        headers={
            "X-Goog-Channel-Id": "ch-1",
            "X-Goog-Message-Number": "42",
            "X-Goog-Resource-State": "sync",
        },
        body=b"",
    )
    assert envelope.channel_id == "ch-1"
    assert envelope.msg_id == "42"
    assert envelope.resource_state == "sync"


def test_parse_notification_missing_headers_raises():
    provider = GoogleCalendarProvider()
    with pytest.raises(ValueError, match="missing channel headers"):
        provider.parse_notification(headers={}, body=b"")


@respx.mock
async def test_full_sync_parses_events_and_deletions():
    respx.get(
        f"https://www.googleapis.com/calendar/v3/calendars/{_CAL_ID}/events",
    ).respond(
        200,
        json={
            "items": [
                {
                    "id": "e-1",
                    "iCalUID": "e-1@uid",
                    "etag": '"abc"',
                    "summary": "Sync meeting",
                    "start": {"dateTime": "2026-04-24T10:00:00Z"},
                    "end": {"dateTime": "2026-04-24T11:00:00Z"},
                    "status": "confirmed",
                    "organizer": {"email": "org@example.com"},
                    "attendees": [{"email": "alice@ex.com"}, {"noEmail": True}],
                    "recurrence": ["RRULE:FREQ=WEEKLY;BYDAY=MO"],
                },
                {"id": "e-2", "status": "cancelled"},
            ],
            "nextSyncToken": "next-token-1",
        },
    )
    async with httpx.AsyncClient() as http:
        provider = GoogleCalendarProvider(http=http)
        result = await provider.full_sync(access_token="at", calendar_id=_CAL_ID)
    assert len(result.events) == 1
    assert result.events[0].ical_uid == "e-1@uid"
    assert result.events[0].attendees == ("alice@ex.com",)
    assert result.events[0].rrule == "FREQ=WEEKLY;BYDAY=MO"
    assert len(result.deleted) == 1
    assert result.deleted[0].external_id == "e-2"
    assert result.next_sync_token == "next-token-1"


@respx.mock
async def test_incremental_410_falls_back_to_full_sync():
    respx.get(
        f"https://www.googleapis.com/calendar/v3/calendars/{_CAL_ID}/events",
    ).mock(
        side_effect=[
            httpx.Response(410, text="gone"),
            httpx.Response(200, json={"items": [], "nextSyncToken": "fresh"}),
        ],
    )
    async with httpx.AsyncClient() as http:
        provider = GoogleCalendarProvider(http=http)
        result = await provider.incremental_sync(
            access_token="at",
            calendar_id=_CAL_ID,
            sync_token="stale",
            delta_link=None,
            ctag=None,
        )
    assert result.next_sync_token == "fresh"


@respx.mock
async def test_incremental_without_token_does_full_sync():
    respx.get(
        f"https://www.googleapis.com/calendar/v3/calendars/{_CAL_ID}/events",
    ).respond(200, json={"items": [], "nextSyncToken": "first"})
    async with httpx.AsyncClient() as http:
        provider = GoogleCalendarProvider(http=http)
        result = await provider.incremental_sync(
            access_token="at",
            calendar_id=_CAL_ID,
            sync_token=None,
            delta_link=None,
            ctag=None,
        )
    assert result.next_sync_token == "first"


@respx.mock
async def test_create_event_sends_title_and_times():
    captured: dict = {}

    def _echo(request: httpx.Request) -> httpx.Response:
        import json as _json
        captured.update(_json.loads(request.content))
        return httpx.Response(
            200,
            json={
                "id": "srv-1",
                "iCalUID": "srv-1@uid",
                "etag": '"zzz"',
                "summary": captured["summary"],
                "start": captured["start"],
                "end": captured["end"],
                "status": "confirmed",
            },
        )

    respx.post(
        f"https://www.googleapis.com/calendar/v3/calendars/{_CAL_ID}/events",
    ).mock(side_effect=_echo)
    async with httpx.AsyncClient() as http:
        provider = GoogleCalendarProvider(http=http)
        pushed = await provider.create_event(
            access_token="at",
            calendar_id=_CAL_ID,
            event=ExternalEvent(
                external_id="",
                ical_uid=None,
                etag=None,
                title="Interview with Anna",
                description="Slack huddle",
                start_at=datetime(2026, 5, 1, 9, 0, tzinfo=timezone.utc),
                end_at=datetime(2026, 5, 1, 10, 0, tzinfo=timezone.utc),
                location=None,
                html_link=None,
                is_cancelled=False,
                rrule=None,
                organizer_email=None,
            ),
        )
    assert captured["summary"] == "Interview with Anna"
    assert "dateTime" in captured["start"]
    assert pushed.external_id == "srv-1"


@respx.mock
async def test_sync_token_expired_raised_outside_incremental():
    respx.get(
        f"https://www.googleapis.com/calendar/v3/calendars/{_CAL_ID}/events",
    ).respond(410, text="gone")
    async with httpx.AsyncClient() as http:
        provider = GoogleCalendarProvider(http=http)
        with pytest.raises(SyncTokenExpiredError):
            await provider.full_sync(access_token="at", calendar_id=_CAL_ID)
