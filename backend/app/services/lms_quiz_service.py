"""Quiz grading: routes by content.mode (single/multi/text/match).

Returns per-option verdicts with 4 discrete states so the client can colour
each option independently (correct-selected / wrong-selected /
correct-missed / wrong-unselected) and expand explanations.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.lms import LMSStep
from app.schemas.lms import QUIZ_MODES
from app.services.lms_progress_service import record_progress


def _now_naive_utc() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _options(content: dict[str, Any]) -> list[dict[str, Any]]:
    raw = content.get("options") or []
    return [o for o in raw if isinstance(o, dict) and "id" in o]


def _grade_single(content: dict[str, Any], picked: str | None) -> dict[str, Any]:
    options = _options(content)
    verdicts: list[dict[str, Any]] = []
    any_correct = False
    for opt in options:
        is_correct = bool(opt.get("is_correct"))
        if is_correct:
            any_correct = True
        was_picked = str(opt["id"]) == (picked or "")
        if was_picked and is_correct:
            state = "correct-selected"
        elif was_picked and not is_correct:
            state = "wrong-selected"
        elif not was_picked and is_correct:
            state = "correct-missed"
        else:
            state = "wrong-unselected"
        verdicts.append({
            "id": str(opt["id"]),
            "state": state,
            "explanation": opt.get("explanation"),
        })
    passed = any_correct and any(
        v["state"] == "correct-selected" for v in verdicts
    ) and not any(v["state"] == "wrong-selected" for v in verdicts)
    return {"passed": passed, "verdicts": verdicts}


def _grade_multi(content: dict[str, Any], picks: list[str]) -> dict[str, Any]:
    options = _options(content)
    picked_ids = {str(p) for p in (picks or []) if isinstance(p, str)}
    verdicts: list[dict[str, Any]] = []
    for opt in options:
        oid = str(opt["id"])
        is_correct = bool(opt.get("is_correct"))
        was_picked = oid in picked_ids
        if was_picked and is_correct:
            state = "correct-selected"
        elif was_picked and not is_correct:
            state = "wrong-selected"
        elif not was_picked and is_correct:
            state = "correct-missed"
        else:
            state = "wrong-unselected"
        verdicts.append({
            "id": oid,
            "state": state,
            "explanation": opt.get("explanation"),
        })
    passed = all(
        v["state"] in ("correct-selected", "wrong-unselected") for v in verdicts
    )
    return {"passed": passed, "verdicts": verdicts}


def _normalize_text(value: str, case_sensitive: bool) -> str:
    text = str(value or "").strip()
    return text if case_sensitive else text.lower()


def _grade_text(content: dict[str, Any], answer: str) -> dict[str, Any]:
    case_sensitive = bool(content.get("case_sensitive", False))
    accept = content.get("accept") or []
    if not isinstance(accept, list):
        accept = []
    target = _normalize_text(str(answer or ""), case_sensitive)
    passed = any(_normalize_text(str(a), case_sensitive) == target for a in accept)
    return {"passed": passed, "verdicts": []}


def _grade_match(content: dict[str, Any], links: list[dict[str, Any]]) -> dict[str, Any]:
    expected_raw = content.get("pairs") or []
    expected = {
        (str(p.get("left")), str(p.get("right")))
        for p in expected_raw
        if isinstance(p, dict)
    }
    picked: set[tuple[str, str]] = set()
    for link in links or []:
        if not isinstance(link, dict):
            continue
        left = str(link.get("left", ""))
        right = str(link.get("right", ""))
        if left and right:
            picked.add((left, right))
    verdicts: list[dict[str, Any]] = []
    for left, right in picked:
        ok = (left, right) in expected
        verdicts.append({
            "id": f"{left}__{right}",
            "state": "correct-selected" if ok else "wrong-selected",
            "explanation": None,
        })
    for left, right in expected - picked:
        verdicts.append({
            "id": f"{left}__{right}",
            "state": "correct-missed",
            "explanation": None,
        })
    passed = picked == expected and len(expected) > 0
    return {"passed": passed, "verdicts": verdicts}


def _score_from_verdicts(verdicts: list[dict[str, Any]], passed: bool) -> int:
    if not verdicts:
        return 100 if passed else 0
    good = sum(
        1 for v in verdicts
        if v["state"] in ("correct-selected", "wrong-unselected")
    )
    return int(round(100 * good / max(1, len(verdicts))))


def _banner_for(mode: str, passed: bool, content: dict[str, Any]) -> str:
    if mode == "text":
        key = "explanation_correct" if passed else "explanation_wrong"
        value = content.get(key)
        if isinstance(value, str):
            return value
    if passed:
        return "Ваш ответ правильный"
    return "Попробуйте ещё раз"


async def grade_quiz(
    db: AsyncSession,
    user_id: str,
    step: LMSStep,
    answers: dict[str, Any],
) -> dict[str, Any]:
    content = dict(step.content or {})
    mode = str(content.get("mode") or "single")
    if mode not in QUIZ_MODES:
        raise HTTPException(status_code=400, detail="Неизвестный режим квиза")
    if mode == "single":
        picked = answers.get("picked")
        result = _grade_single(content, picked if isinstance(picked, str) else None)
    elif mode == "multi":
        picks = answers.get("picks") or []
        if not isinstance(picks, list):
            picks = []
        result = _grade_multi(content, picks)
    elif mode == "text":
        result = _grade_text(content, str(answers.get("answer") or ""))
    else:
        links = answers.get("links") or []
        if not isinstance(links, list):
            links = []
        result = _grade_match(content, links)
    score = _score_from_verdicts(result["verdicts"], result["passed"])
    banner = _banner_for(mode, result["passed"], content)
    progress = await record_progress(
        db, user_id, step.id,
        "completed" if result["passed"] else "failed",
        score,
        {"mode": mode, "answers": answers},
    )
    return {
        "passed": result["passed"],
        "score": score,
        "options": result["verdicts"],
        "banner": banner,
        "xp_gain": int(progress.get("xp_gain") or 0),
        "certificate_code": progress.get("certificate_code"),
    }
