"""Parquet dataset contract shared by the synthetic generator and the DB ETL.

Both Stage 2 (synthetic) and Stage 4 (real-data export) must write these exact
column sets so the trainer is source-agnostic.
"""

from __future__ import annotations

# Behavioural action vocabulary (mirrors backend vacancy_interaction actions
# plus the Stage-1 gap additions: link_click, apply_started, like, dislike).
POSITIVE_ACTIONS: tuple[str, ...] = ("view", "favorite", "apply", "like", "link_click")
NEGATIVE_ACTIONS: tuple[str, ...] = ("skip", "hide", "dislike")
ALL_ACTIONS: tuple[str, ...] = POSITIVE_ACTIONS + NEGATIVE_ACTIONS + ("apply_started",)

# Per-action implicit weight used to seed graph edge weights and retrieval labels.
ACTION_WEIGHT: dict[str, float] = {
    "view": 0.1, "link_click": 0.2, "apply_started": 0.3, "favorite": 0.6,
    "like": 0.5, "apply": 0.8, "skip": -0.3, "hide": -0.6, "dislike": -0.7,
}

# Outcome events (mirrors backend vacancy_outcome) → ranking labels.
OUTCOME_EVENTS: tuple[str, ...] = (
    "applied", "invited", "interview_scheduled", "interview_completed",
    "offer_sent", "hired", "rejected_by_employer", "withdrawn_by_candidate",
)

STUDENT_COLUMNS: tuple[str, ...] = (
    "student_id", "target_roles", "tool_levels", "normatives", "doc_sections",
    "object_types", "soft_skills", "ai_tools", "work_format", "course",
    "pay_min", "travel_ready", "own_laptop", "weekly_load", "city",
    "about_me", "text_vec",
)

VACANCY_COLUMNS: tuple[str, ...] = (
    "vacancy_id", "company_id", "direction", "required_tools",
    "required_normatives", "documentation_section", "object_types",
    "required_soft_skills", "work_format", "target_courses", "salary_from",
    "salary_to", "duration_weeks", "hours_per_week", "city", "title",
    "text_vec", "published_days_ago",
)

COMPANY_COLUMNS: tuple[str, ...] = (
    "company_id", "company_size", "cities", "company_type", "industry",
)

INTERACTION_COLUMNS: tuple[str, ...] = (
    "student_id", "vacancy_id", "action", "weight", "dwell_seconds", "ts_days_ago",
)

OUTCOME_COLUMNS: tuple[str, ...] = (
    "student_id", "vacancy_id", "event", "actor", "ts_days_ago",
)
