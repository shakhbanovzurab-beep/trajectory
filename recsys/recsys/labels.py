"""Outcome → relevance label mapping for the GNN ranker.

Mirrors the backend ``app/ml/labels.py`` weights so synthetic and real training
agree. Stronger events dominate; per (student, vacancy) the max label is taken.
"""

from __future__ import annotations

EVENT_LABELS: dict[str, float] = {
    "hired": 1.0,
    "offer_sent": 0.7,
    "interview_completed": 0.7,
    "interview_scheduled": 0.5,
    "applied": 0.4,
    "invited": 0.3,
    "rejected_by_employer": 0.0,
    "withdrawn_by_candidate": 0.0,
}


def pair_labels(outcome_rows: list[dict]) -> dict[tuple[str, str], float]:
    """Collapse outcome events into a label per (student_id, vacancy_id)."""
    out: dict[tuple[str, str], float] = {}
    for row in outcome_rows:
        key = (row["student_id"], row["vacancy_id"])
        label = EVENT_LABELS.get(row["event"], 0.0)
        out[key] = max(out.get(key, 0.0), label)
    return out
