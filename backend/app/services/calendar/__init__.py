"""Calendar sync engine.

Layered:
    base.py             — provider interface (CalendarProvider) + DTOs
    rate_limiter.py     — per-user token bucket in Redis
    circuit_breaker.py  — per-provider failure-shedding
    google_calendar.py  — Google Calendar API adapter (syncToken + watch)
    microsoft_calendar.py — Microsoft Graph adapter (delta + subscriptions)
    caldav_calendar.py  — CalDAV adapter (CTag polling)
    conflict_detector.py — local+external overlap checks for scheduling UX
    sync_orchestrator.py — public entry points: sync_integration,
                           push_trajectory_event, handle_external_notification
"""
