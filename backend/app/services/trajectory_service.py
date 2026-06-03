"""«Моя траектория» — profile-driven, versioned skill-graph generation.

Generates a roadmap.sh-style skill graph from the student's construction profile
via DeepSeek, versions every change (FULL_REBUILD on role change, otherwise
PATCH_UPDATE that preserves learned nodes and earned XP), and exposes a minimal
XP progression (mark a node done → award its xp_required).
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
import uuid
from typing import Any

from openai import AsyncOpenAI
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.construction_student_profile import ConstructionStudentProfile
from app.models.trajectory import StudentTrajectory
from app.models.user import User
from app.schemas.trajectory import GenerateTrajectoryIn, TrajectoryGraph
from app.services import token_tracking_service as _tok
from app.services import trajectory_prompt as _prompt

logger = logging.getLogger(__name__)

_MODEL = "deepseek-chat"
_FEATURE = "my_trajectory"

_LEVELS = (
    (100, "Начинающий специалист"),
    (300, "Специалист"),
    (700, "Специалист 2 категории"),
    (1200, "Ведущий специалист"),
    (2000, "Главный специалист"),
)


class TrajectoryError(Exception):
    """Raised when the LLM call or its output cannot be turned into a graph."""


# --------------------------------------------------------------------------- #
# XP / professional level                                                      #
# --------------------------------------------------------------------------- #
def xp_total(xp_snapshot: dict[str, Any]) -> int:
    return sum(int(v) for v in xp_snapshot.values())


def professional_level(total: int) -> str:
    for threshold, label in _LEVELS:
        if total < threshold:
            return label
    return "Эксперт / руководитель направления"


# --------------------------------------------------------------------------- #
# LLM call                                                                     #
# --------------------------------------------------------------------------- #
def _client() -> AsyncOpenAI:
    return AsyncOpenAI(
        api_key=settings.deepseek_api_key,
        base_url=settings.deepseek_base_url,
    )


def _extract_json(raw: str) -> dict[str, Any]:
    raw = raw.strip()
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", raw, re.DOTALL)
        if not match:
            raise TrajectoryError("LLM did not return JSON")
        try:
            return json.loads(match.group())
        except json.JSONDecodeError as exc:
            raise TrajectoryError(f"Invalid JSON from LLM: {exc}") from exc


async def _call_llm(
    inputs: dict[str, Any],
    change_type: str,
    prev_payload: dict[str, Any] | None,
) -> tuple[TrajectoryGraph, str]:
    user_msg = _prompt.render_user_message(inputs, change_type, prev_payload)
    try:
        resp = await _client().chat.completions.create(
            model=_MODEL,
            messages=[
                {"role": "system", "content": _prompt.SYSTEM_PROMPT},
                {"role": "user", "content": user_msg},
            ],
            temperature=0.3,
            max_tokens=4000,
            response_format={"type": "json_object"},
        )
    except Exception as exc:  # noqa: BLE001 — DeepSeek client surfaces many error types
        raise TrajectoryError(f"DeepSeek request failed: {exc}") from exc
    content = resp.choices[0].message.content or ""
    if resp.usage:
        await _tok.record(
            _MODEL, _FEATURE,
            resp.usage.prompt_tokens, resp.usage.completion_tokens,
        )
    graph = TrajectoryGraph.model_validate(_extract_json(content))
    return graph, content


# --------------------------------------------------------------------------- #
# Versioning helpers                                                           #
# --------------------------------------------------------------------------- #
def _profile_hash(inputs: dict[str, Any]) -> str:
    blob = json.dumps(inputs, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()


def _decide_change_type(
    prev: StudentTrajectory | None, target_role: str, force_rebuild: bool,
) -> str:
    if prev is None or force_rebuild:
        return "FULL_REBUILD"
    if (prev.target_role or "") != (target_role or ""):
        return "FULL_REBUILD"
    return "PATCH_UPDATE"


def _merge_patch(
    prev_payload: dict[str, Any], graph: TrajectoryGraph,
) -> dict[str, Any]:
    """Keep learned nodes; nodes absent from the new graph become deprecated."""
    new_payload = graph.model_dump(by_alias=True)
    new_ids = {n["id"] for n in new_payload["nodes"]}
    for node in prev_payload.get("nodes", []):
        if node.get("id") not in new_ids:
            node = {**node, "deprecated": True}
            new_payload["nodes"].append(node)
    return new_payload


async def _latest_active(
    db: AsyncSession, student_id: str,
) -> StudentTrajectory | None:
    rows = await db.execute(
        select(StudentTrajectory).where(
            StudentTrajectory.student_id == student_id,
            StudentTrajectory.status == "active",
        ).order_by(StudentTrajectory.version.desc()).limit(1)
    )
    return rows.scalar_one_or_none()


async def _archive_active(db: AsyncSession, student_id: str) -> None:
    await db.execute(
        update(StudentTrajectory)
        .where(
            StudentTrajectory.student_id == student_id,
            StudentTrajectory.status == "active",
        )
        .values(status="archived")
    )


def _compose(
    change_type: str, prev: StudentTrajectory | None, graph: TrajectoryGraph,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Return (payload, xp_snapshot) for the new version."""
    if change_type == "PATCH_UPDATE" and prev is not None:
        return _merge_patch(prev.payload, graph), dict(prev.xp_snapshot)
    return graph.model_dump(by_alias=True), {}


# --------------------------------------------------------------------------- #
# Public API                                                                   #
# --------------------------------------------------------------------------- #
async def generate(
    db: AsyncSession, user: User, body: GenerateTrajectoryIn,
) -> StudentTrajectory:
    profile = await db.get(ConstructionStudentProfile, user.id)
    inputs = _prompt.build_inputs(user, profile, body.target_role)
    prev = await _latest_active(db, user.id)
    change_type = _decide_change_type(prev, inputs["TARGET_ROLE"], body.force_rebuild)
    graph, raw = await _call_llm(inputs, change_type, prev.payload if prev else None)
    payload, xp = _compose(change_type, prev, graph)
    await _archive_active(db, user.id)
    record = StudentTrajectory(
        group_id=prev.group_id if prev else str(uuid.uuid4()),
        student_id=user.id,
        version=(prev.version + 1) if prev else 1,
        based_on_version=prev.version if prev else None,
        status="active",
        change_type=change_type,
        target_role=inputs["TARGET_ROLE"] or None,
        profile_hash=_profile_hash(inputs),
        model=_MODEL,
        payload=payload,
        xp_snapshot=xp,
        skills_snapshot={"skills": inputs["SKILLS"], "level": inputs["LEVEL"]},
        raw_response=raw,
    )
    db.add(record)
    await db.flush()
    return record


async def active_for_student(
    db: AsyncSession, student_id: str,
) -> StudentTrajectory | None:
    return await _latest_active(db, student_id)


async def list_versions(
    db: AsyncSession, student_id: str, limit: int = 50,
) -> list[StudentTrajectory]:
    rows = await db.execute(
        select(StudentTrajectory)
        .where(StudentTrajectory.student_id == student_id)
        .order_by(StudentTrajectory.version.desc())
        .limit(limit)
    )
    return list(rows.scalars())


async def get_version(
    db: AsyncSession, student_id: str, version: int,
) -> StudentTrajectory | None:
    rows = await db.execute(
        select(StudentTrajectory).where(
            StudentTrajectory.student_id == student_id,
            StudentTrajectory.version == version,
        ).limit(1)
    )
    return rows.scalar_one_or_none()


def _node_xp(payload: dict[str, Any], node_id: str) -> int | None:
    for node in payload.get("nodes", []):
        if node.get("id") == node_id:
            return int(node.get("xp_required", 0))
    return None


async def mark_node_done(
    db: AsyncSession, user: User, node_id: str,
) -> StudentTrajectory:
    record = await _latest_active(db, user.id)
    if record is None:
        raise TrajectoryError("Активная траектория не найдена")
    award = _node_xp(record.payload, node_id)
    if award is None:
        raise TrajectoryError(f"Узел {node_id} не найден в траектории")
    snapshot = dict(record.xp_snapshot)
    snapshot[node_id] = award
    record.xp_snapshot = snapshot
    await db.flush()
    return record
