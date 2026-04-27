"""CalDAV adapter — Yandex 360, Nextcloud, Fastmail, iCloud.

No push notifications: CalDAV has no native watch. Phase 3 polls the
collection's CTag (``DAV:getctag``) every 5 min and runs a diff pass only
when it changes. RRULE comes through in the raw iCalendar body; we surface
it verbatim for the orchestrator to persist.

The ``caldav`` library is synchronous — we wrap it in ``asyncio.to_thread``
to keep the worker event loop unblocked.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone

from app.services.calendar.base import (
    CalendarProvider,
    ExternalEvent,
    NotificationEnvelope,
    PushChannel,
    SyncResult,
)

logger = logging.getLogger(__name__)


class CalDAVCalendarProvider(CalendarProvider):
    """CalDAV provider. ``access_token`` holds the app-password; the server
    URL and username ride along on the connection config, not here."""

    provider_key = "caldav"

    def __init__(self, server_url: str, username: str) -> None:
        self._server_url = server_url
        self._username = username

    async def list_calendars(self, access_token: str) -> tuple[dict, ...]:
        def _work() -> tuple[dict, ...]:
            client = self._principal(access_token)
            principal = client.principal()
            return tuple(
                {
                    "id": str(cal.url),
                    "summary": cal.name,
                    "primary": False,
                    "time_zone": None,
                }
                for cal in principal.calendars()
            )

        return await asyncio.to_thread(_work)

    async def full_sync(self, *, access_token: str, calendar_id: str) -> SyncResult:
        return await self._collect(access_token, calendar_id)

    async def incremental_sync(
        self,
        *,
        access_token: str,
        calendar_id: str,
        sync_token: str | None,
        delta_link: str | None,
        ctag: str | None,
    ) -> SyncResult:
        # CalDAV has no server-side diff; caller checks CTag to decide whether
        # to even invoke this method. When we're called, we do a full walk
        # and the orchestrator reconciles via external_event_mapping.
        return await self._collect(access_token, calendar_id)

    async def create_event(
        self,
        *,
        access_token: str,
        calendar_id: str,
        event: ExternalEvent,
    ) -> ExternalEvent:
        raise NotImplementedError(
            "CalDAV write-path lands in Phase 3.b (requires iCalendar serializer); "
            "inbound sync is prioritised first.",
        )

    async def update_event(
        self,
        *,
        access_token: str,
        calendar_id: str,
        external_id: str,
        etag: str | None,
        event: ExternalEvent,
    ) -> ExternalEvent:
        raise NotImplementedError("CalDAV write-path lands in Phase 3.b")

    async def delete_event(
        self, *, access_token: str, calendar_id: str, external_id: str,
    ) -> None:
        raise NotImplementedError("CalDAV write-path lands in Phase 3.b")

    async def register_push(
        self,
        *,
        access_token: str,
        calendar_id: str,
        webhook_url: str,
        client_state: str,
    ) -> PushChannel | None:
        return None  # CalDAV has no push; orchestrator falls back to polling

    async def unregister_push(
        self, *, access_token: str, channel: PushChannel,
    ) -> None:
        return None

    def parse_notification(self, headers: dict, body: bytes) -> NotificationEnvelope:
        raise NotImplementedError("CalDAV doesn't deliver push notifications")

    async def fetch_ctag(self, access_token: str, calendar_id: str) -> str | None:
        """Return the server's CTag for a collection, if advertised."""

        def _work() -> str | None:
            client = self._principal(access_token)
            calendar = client.calendar(url=calendar_id)
            props = calendar.get_properties(["{http://calendarserver.org/ns/}getctag"])
            for _, value in props.items():
                return str(value)
            return None

        try:
            return await asyncio.to_thread(_work)
        except Exception as exc:  # noqa: BLE001 — CalDAV servers vary
            logger.info("CalDAV CTag fetch failed for %s: %s", calendar_id, exc)
            return None

    async def _collect(self, access_token: str, calendar_id: str) -> SyncResult:
        def _work() -> tuple[tuple[ExternalEvent, ...], str | None]:
            client = self._principal(access_token)
            calendar = client.calendar(url=calendar_id)
            events: list[ExternalEvent] = []
            for raw_event in calendar.events():
                events.append(_parse_caldav_event(raw_event))
            new_ctag = None
            props = calendar.get_properties(["{http://calendarserver.org/ns/}getctag"])
            for _, value in props.items():
                new_ctag = str(value)
                break
            return tuple(events), new_ctag

        events, new_ctag = await asyncio.to_thread(_work)
        return SyncResult(
            events=events,
            deleted=(),  # CalDAV deletes surface as "missing from collection" on reconcile
            next_sync_token=None,
            next_delta_link=None,
            next_ctag=new_ctag,
        )

    def _principal(self, access_token: str):
        import caldav  # local import keeps import-time light for unit tests

        return caldav.DAVClient(
            url=self._server_url, username=self._username, password=access_token,
        )


def _parse_caldav_event(raw_event) -> ExternalEvent:  # noqa: ANN001 — caldav.Event
    ical = raw_event.icalendar_component
    dtstart = _ical_dt(ical.get("DTSTART"))
    dtend = _ical_dt(ical.get("DTEND"))
    rrule_prop = ical.get("RRULE")
    rrule_str = _rrule_to_str(rrule_prop) if rrule_prop else None
    return ExternalEvent(
        external_id=str(raw_event.url),
        ical_uid=str(ical.get("UID", "")),
        etag=getattr(raw_event, "etag", None),
        title=str(ical.get("SUMMARY", "")),
        description=str(ical.get("DESCRIPTION", "")) if ical.get("DESCRIPTION") else None,
        start_at=dtstart,
        end_at=dtend,
        location=str(ical.get("LOCATION", "")) if ical.get("LOCATION") else None,
        html_link=None,
        is_cancelled=(str(ical.get("STATUS", "")).upper() == "CANCELLED"),
        rrule=rrule_str,
        organizer_email=_organizer_email(ical.get("ORGANIZER")),
        attendees=(),
        raw={"icalendar": str(ical)},
    )


def _ical_dt(prop) -> datetime:  # noqa: ANN001 — icalendar vDDDTypes
    if prop is None:
        return datetime.now(timezone.utc)
    dt = prop.dt
    if isinstance(dt, datetime):
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    # datetime.date → treat as all-day start at UTC midnight
    return datetime(dt.year, dt.month, dt.day, tzinfo=timezone.utc)


def _rrule_to_str(prop) -> str:  # noqa: ANN001 — icalendar vRecur
    parts = [f"{key}={','.join(map(str, values))}" for key, values in prop.items()]
    return ";".join(parts)


def _organizer_email(prop) -> str | None:  # noqa: ANN001
    if prop is None:
        return None
    raw = str(prop)
    return raw[len("mailto:"):] if raw.lower().startswith("mailto:") else raw
