"""HTTP client for the neural recsys microservice (two-tower + GNN).

Primary recommendation path. A lightweight circuit breaker trips after repeated
failures so a recsys outage degrades to the legacy pgvector/construction_signals
path instead of failing requests. All public calls return ``None`` to signal the
caller to fall back.
"""

from __future__ import annotations

import logging
import time

import httpx

from app.config import Settings

logger = logging.getLogger(__name__)
settings = Settings()

_FAIL_THRESHOLD = 3
_COOLDOWN_SECONDS = 30.0


class _Breaker:
    """Minimal in-process circuit breaker shared across requests."""

    def __init__(self) -> None:
        self.failures = 0
        self.open_until = 0.0

    def allow(self) -> bool:
        return time.monotonic() >= self.open_until

    def record_success(self) -> None:
        self.failures = 0
        self.open_until = 0.0

    def record_failure(self) -> None:
        self.failures += 1
        if self.failures >= _FAIL_THRESHOLD:
            self.open_until = time.monotonic() + _COOLDOWN_SECONDS
            logger.warning("recsys circuit open for %.0fs", _COOLDOWN_SECONDS)


_breaker = _Breaker()


def _vec(embedding) -> list[float] | None:
    if embedding is None:
        return None
    return [float(x) for x in embedding]


async def _post(path: str, payload: dict) -> dict | None:
    if not settings.recsys_enabled or not _breaker.allow():
        return None
    timeout = settings.recsys_timeout_ms / 1000.0
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(f"{settings.recsys_url}{path}", json=payload)
        resp.raise_for_status()
        _breaker.record_success()
        return resp.json()
    except Exception as exc:  # noqa: BLE001 — any failure → fallback
        _breaker.record_failure()
        logger.warning("recsys call %s failed: %s", path, exc)
        return None


def build_student_features(user, profile) -> dict:
    """Map a user + construction profile onto the recsys encoder feature dict."""
    return {
        "target_roles": getattr(profile, "target_roles", None) or [],
        "tool_levels": getattr(profile, "tool_levels", None) or {},
        "normatives": getattr(profile, "normative_docs", None) or [],
        "doc_sections": getattr(profile, "documentation_sections", None) or [],
        "object_types": getattr(profile, "object_types", None) or [],
        "soft_skills": getattr(profile, "soft_skills", None) or [],
        "ai_tools": getattr(profile, "ai_tools", None) or [],
        "work_format": getattr(profile, "work_format", None) or [],
        "course": getattr(user, "course", None) or 0,
        "pay_min": getattr(profile, "pay_min", None) or 0,
        "travel_ready": str(getattr(profile, "travel_ready", "")) in {"yes", "true", "True"},
        "own_laptop": str(getattr(profile, "own_laptop", "")) in {"yes", "true", "True"},
        "weekly_load": _digits(getattr(profile, "weekly_load", "")),
    }


def build_vacancy_features(vacancy) -> dict:
    """Map a vacancy ORM row onto the recsys encoder feature dict."""
    keys = (
        "direction", "required_tools", "required_normatives",
        "documentation_section", "object_types", "required_soft_skills",
        "work_format", "target_courses", "salary_from", "salary_to",
        "duration_weeks", "hours_per_week",
    )
    return {k: getattr(vacancy, k, None) for k in keys}


def _digits(value) -> int:
    digits = "".join(ch for ch in str(value or "") if ch.isdigit())
    return int(digits[:2]) if digits else 0


async def recommend_vacancies(user, profile, top_k: int) -> list[dict] | None:
    """Return [{vacancy_id, match_score}] or None to fall back."""
    payload = {
        "entity_id": user.id,
        "features": build_student_features(user, profile),
        "text_vec": _vec(getattr(user, "embedding", None)),
        "k": top_k,
    }
    data = await _post("/v1/recommend/vacancies", payload)
    return _normalize(data, "id", "vacancy_id")


async def recommend_students(vacancy, top_k: int) -> list[dict] | None:
    """Return [{student_id, match_score}] or None to fall back."""
    payload = {
        "entity_id": vacancy.id,
        "features": build_vacancy_features(vacancy),
        "text_vec": _vec(getattr(vacancy, "embedding", None)),
        "k": top_k,
    }
    data = await _post("/v1/recommend/students", payload)
    return _normalize(data, "id", "student_id")


def _normalize(data: dict | None, src_key: str, out_key: str) -> list[dict] | None:
    if not data or "results" not in data:
        return None
    return [
        {out_key: r[src_key], "match_score": r.get("score", 0)}
        for r in data["results"]
    ]
