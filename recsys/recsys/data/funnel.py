"""Probabilistic interaction funnel driven by content affinity.

Given the affinity of a shown (student, vacancy) pair, emit a realistic chain of
behavioural events (view → favorite/apply → outcome) plus a negative stream
(skip/hide) for poor matches. Higher affinity ⇒ longer dwell, more positives,
fewer rejections.
"""

from __future__ import annotations

from recsys.data.schemas import ACTION_WEIGHT


def _row(student_id: str, vacancy_id: str, action: str, dwell: float, ts: int) -> dict:
    return {
        "student_id": student_id, "vacancy_id": vacancy_id, "action": action,
        "weight": ACTION_WEIGHT.get(action, 0.0), "dwell_seconds": round(dwell, 1),
        "ts_days_ago": ts,
    }


def _outcome(student_id: str, vacancy_id: str, event: str, actor: str, ts: int) -> dict:
    return {
        "student_id": student_id, "vacancy_id": vacancy_id, "event": event,
        "actor": actor, "ts_days_ago": ts,
    }


def _outcome_chain(rng, sid: str, vid: str, aff: float, ts: int) -> list[dict]:
    """Application → hire progression; each step survives with prob ∝ affinity."""
    out = [_outcome(sid, vid, "applied", "student", ts)]
    stages = (("invited", "employer"), ("interview_scheduled", "employer"),
              ("interview_completed", "student"), ("offer_sent", "employer"),
              ("hired", "employer"))
    p = 0.3 + 0.6 * aff
    for event, actor in stages:
        if rng.random() > p:
            if rng.random() > 0.5:
                out.append(_outcome(sid, vid, "rejected_by_employer", "employer", ts))
            return out
        out.append(_outcome(sid, vid, event, actor, ts))
        p *= 0.85
    return out


def simulate(rng, sid: str, vid: str, aff: float, ts: int) -> tuple[list[dict], list[dict]]:
    """Return (interaction_rows, outcome_rows) for one shown pair."""
    interactions: list[dict] = []
    outcomes: list[dict] = []

    if rng.random() > 0.15 + 0.8 * aff:  # low-affinity items often get skipped on sight
        interactions.append(_row(sid, vid, "skip", rng.uniform(0.5, 3.0), ts))
        return interactions, outcomes

    dwell = float(rng.gamma(2.0, 5.0 + 25.0 * aff))
    interactions.append(_row(sid, vid, "view", dwell, ts))
    if aff > 0.5 and rng.random() < aff:
        interactions.append(_row(sid, vid, "link_click", rng.uniform(2, 10), ts))
    if rng.random() < aff:
        interactions.append(_row(sid, vid, "favorite", dwell, ts))
    if rng.random() < 0.2 * (1.0 - aff):
        interactions.append(_row(sid, vid, "hide", dwell, ts))

    if rng.random() < aff * aff:
        interactions.append(_row(sid, vid, "apply", dwell, ts))
        outcomes.extend(_outcome_chain(rng, sid, vid, aff, ts))
    elif rng.random() < 0.3 * aff:
        interactions.append(_row(sid, vid, "apply_started", dwell, ts))  # abandoned
    return interactions, outcomes
