"""Unified state machine for the side-jobs v2 lifecycle.

Linear flow with explicit branches:
    DRAFT → PUBLISHED → MATCHING → IN_PROGRESS → SUBMITTED → REVIEW → ACCEPTED → PAID → CLOSED
                                                              ↓
                                                          REVISION → IN_PROGRESS
                                       ↓
                                   CANCELLED (terminal from any non-terminal state)
                                       ↓ (from REVIEW or later)
                                   DISPUTED → ARBITRATION → RESOLVED → CLOSED
"""

from __future__ import annotations

from fastapi import HTTPException


_TRANSITIONS: dict[str, set[str]] = {
    "DRAFT": {"PUBLISHED", "CANCELLED"},
    "PUBLISHED": {"MATCHING", "CANCELLED"},
    "MATCHING": {"IN_PROGRESS", "CANCELLED"},
    "IN_PROGRESS": {"SUBMITTED", "CANCELLED", "DISPUTED"},
    "SUBMITTED": {"REVIEW", "CANCELLED"},
    "REVIEW": {"ACCEPTED", "REVISION", "DISPUTED", "CANCELLED"},
    "REVISION": {"IN_PROGRESS", "CANCELLED"},
    "ACCEPTED": {"PAID", "CLOSED"},
    "PAID": {"CLOSED"},
    "DISPUTED": {"ARBITRATION", "IN_PROGRESS", "CANCELLED"},
    "ARBITRATION": {"RESOLVED", "CANCELLED"},
    "RESOLVED": {"CLOSED"},
    "CLOSED": set(),
    "CANCELLED": set(),
}

TERMINAL_STATUSES = {"CLOSED", "CANCELLED"}
DISPUTABLE_STATUSES = {"IN_PROGRESS", "SUBMITTED", "REVIEW", "REVISION", "ACCEPTED"}
SUBMISSION_OPEN_STATUSES = {"IN_PROGRESS", "SUBMITTED", "REVIEW", "REVISION"}


def allowed_next(current: str) -> set[str]:
    return _TRANSITIONS.get(current, set())


def assert_transition(current: str, target: str) -> None:
    if target not in allowed_next(current):
        raise HTTPException(
            status_code=400,
            detail=f"Переход {current} → {target} запрещён",
        )


def is_terminal(status: str) -> bool:
    return status in TERMINAL_STATUSES


def can_dispute(status: str) -> bool:
    return status in DISPUTABLE_STATUSES


def can_submit(status: str) -> bool:
    return status in SUBMISSION_OPEN_STATUSES


def is_overdue(job) -> bool:
    return job.overdue_at is not None and job.status not in TERMINAL_STATUSES


def overdue_locks_student(job) -> bool:
    return is_overdue(job)


INTELLECTUAL_TEMPLATES = {"drawing", "calculation"}


def is_intellectual(job) -> bool:
    return job.template in INTELLECTUAL_TEMPLATES
