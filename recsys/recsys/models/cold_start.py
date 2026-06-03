"""Cold-start / degradation fallback (Stage 3c).

Pure content-based ranking via :mod:`recsys.scoring`. Used when an entity has no
learned embedding (too new), feature coverage is below threshold, or the neural
models are unavailable. This mirrors the legacy backend ``construction_signals``
path that now acts as the safety net.
"""

from __future__ import annotations

from recsys import scoring


def rank_vacancies(student: dict, vacancies: list[dict], top_k: int) -> list[dict]:
    """Return the top-k vacancies for a student by content affinity."""
    scored = [
        {"vacancy_id": v["vacancy_id"], "score": scoring.affinity(student, v)}
        for v in vacancies
    ]
    scored.sort(key=lambda r: r["score"], reverse=True)
    return scored[:top_k]


def rank_students(vacancy: dict, students: list[dict], top_k: int) -> list[dict]:
    """Return the top-k student candidates for a vacancy by content affinity."""
    scored = [
        {"student_id": s["student_id"], "score": scoring.affinity(s, vacancy)}
        for s in students
    ]
    scored.sort(key=lambda r: r["score"], reverse=True)
    return scored[:top_k]
