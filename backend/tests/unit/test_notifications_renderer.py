"""Template renderer — per-channel block selection + subject."""

from __future__ import annotations

from app.services.notifications.renderer import render


def _context() -> dict:
    return {
        "candidate_name": "Анна Петрова",
        "company_name": "Acme",
        "vacancy_title": "DS",
        "start_at_human": "01.05.2026 10:00",
        "end_at_human": "01.05.2026 11:00",
        "timezone": "UTC",
        "meeting_join_url": "https://example.com/meet",
        "organizer_email": "hr@acme.ru",
    }


def test_email_rendering_produces_subject_text_html():
    message = render("interview_invited", _context(), channel_type="email")
    assert message.subject and "Acme" in message.subject
    assert "Анна Петрова" in message.text
    assert message.html and "<strong>" in message.html


def test_slack_channel_uses_slack_block():
    message = render("interview_invited", _context(), channel_type="slack")
    assert ":calendar:" in message.text
    assert message.html is None


def test_telegram_channel_uses_html_tags():
    message = render("interview_invited", _context(), channel_type="telegram")
    assert "<b>" in message.text


def test_reminder_template_has_lead_human():
    ctx = _context() | {"lead_human": "1 ч."}
    message = render("interview_reminder", ctx, channel_type="email")
    assert "1 ч." in message.text


def test_cancelled_template_subject_contains_vacancy():
    message = render(
        "interview_cancelled",
        _context() | {"reason": "recruiter rescheduled"},
        channel_type="email",
    )
    assert "DS" in (message.subject or "")
