"""iCalendar (RFC 5545) attachment builder for interview invitations.

We build ICS bodies with the ``icalendar`` library to stay RFC-compliant
(escaping, line folding, DTSTAMP, TZID). Three METHODs are supported, one
per state transition:
    REQUEST — initial invite or reschedule notification
    CANCEL  — slot withdrawn
    PUBLISH — informational update (no action from attendees)

The UID stays stable across the whole lifecycle so clients (Outlook, Gmail,
Apple Mail) treat CANCEL as a real cancellation of the original event.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from icalendar import Calendar, Event, vCalAddress, vText

from app.services.notifications.base import MessageAttachment


@dataclass(frozen=True)
class IcsRequest:
    """Everything needed to render one ICS body."""

    uid: str
    title: str
    description: str
    location: str | None
    start_at: datetime
    end_at: datetime
    organizer_email: str | None
    attendees: tuple[str, ...] = ()
    sequence: int = 0


def build_invite(payload: IcsRequest) -> MessageAttachment:
    """Render a METHOD:REQUEST ICS — initial invite or reschedule."""
    return _render(payload, method="REQUEST", status="CONFIRMED")


def build_cancel(payload: IcsRequest) -> MessageAttachment:
    """Render a METHOD:CANCEL ICS — pulled by clients as an event removal."""
    return _render(payload, method="CANCEL", status="CANCELLED")


def build_update(payload: IcsRequest) -> MessageAttachment:
    """METHOD:PUBLISH — informational, attendees don't need to RSVP again."""
    return _render(payload, method="PUBLISH", status="CONFIRMED")


def _render(
    payload: IcsRequest, *, method: str, status: str,
) -> MessageAttachment:
    cal = Calendar()
    cal.add("prodid", "-//Trajectory//Integrations//RU")
    cal.add("version", "2.0")
    cal.add("method", method)

    event = Event()
    event.add("uid", payload.uid)
    event.add("summary", payload.title)
    event.add("description", payload.description)
    event.add("dtstart", _to_utc(payload.start_at))
    event.add("dtend", _to_utc(payload.end_at))
    event.add("dtstamp", datetime.now(timezone.utc))
    event.add("sequence", payload.sequence)
    event.add("status", status)
    if payload.location:
        event.add("location", payload.location)
    _attach_principals(event, payload)
    cal.add_component(event)

    data = cal.to_ical()
    filename = "cancel.ics" if method == "CANCEL" else "invite.ics"
    content_type = _content_type_for(method)
    return MessageAttachment(
        filename=filename, content_type=content_type, data=data,
    )


def _content_type_for(method: str) -> str:
    sep = chr(0x3B) + " "  # MIME parameter separator
    return sep.join(("text/calendar", f"method={method}", 'charset="utf-8"'))


def _attach_principals(event: Event, payload: IcsRequest) -> None:
    if payload.organizer_email:
        organizer = vCalAddress(f"mailto:{payload.organizer_email}")
        organizer.params["cn"] = vText("Траектория")
        event.add("organizer", organizer)
    for email in payload.attendees:
        attendee = vCalAddress(f"mailto:{email}")
        attendee.params["RSVP"] = vText("TRUE")
        attendee.params["CUTYPE"] = vText("INDIVIDUAL")
        attendee.params["PARTSTAT"] = vText("NEEDS-ACTION")
        attendee.params["ROLE"] = vText("REQ-PARTICIPANT")
        event.add("attendee", attendee, encode=0)


def _to_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
