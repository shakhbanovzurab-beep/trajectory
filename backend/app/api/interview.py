"""Interview trainer API endpoints."""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone
from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import Response
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.interview import (
    CompleteSessionRequest,
    CreateSessionRequest,
    RealtimeTokenResponse,
    SaveTranscriptRequest,
    SessionListResponse,
    SessionResponse,
)
from app.services import interview_ai_service, interview_pdf_service
from app.services.auth_service import get_current_user
from app.utils.rate_limit import limiter

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/interview", tags=["interview"])

_VALID_DIRECTIONS = {
    "data_science", "ml_engineering", "data_analytics",
    "mlops_devops", "data_engineering", "nlp_llm", "computer_vision",
}
_VALID_LANGUAGES = {"ru", "en"}


# ---------------------------------------------------------------------------
# DB helpers
# ---------------------------------------------------------------------------


async def _insert_session(db: AsyncSession, row: Dict[str, Any]) -> None:
    await db.execute(
        text("""
        INSERT INTO interview_sessions
            (id, user_id, direction, language, status, questions_count,
             transcript, created_at)
        VALUES
            (:id, :user_id, :direction, :language, :status, :questions_count,
             :transcript, :created_at)
        """),
        row,
    )
    await db.commit()


async def _get_session_row(
    db: AsyncSession, session_id: str, user_id: str
) -> Any:
    result = await db.execute(
        text("SELECT * FROM interview_sessions WHERE id = :id AND user_id = :uid"),
        {"id": session_id, "uid": user_id},
    )
    return result.mappings().first()


_ALLOWED_UPDATE_FIELDS = frozenset({
    "status", "started_at", "ended_at", "duration_seconds",
    "questions_count", "transcript", "feedback", "overall_score",
})


async def _update_session(
    db: AsyncSession, session_id: str, fields: Dict[str, Any]
) -> None:
    unknown = set(fields) - _ALLOWED_UPDATE_FIELDS
    if unknown:
        raise ValueError(f"Unknown fields: {unknown}")
    from sqlalchemy import table, column as sa_col
    tbl = table("interview_sessions", *[sa_col(k) for k in fields], sa_col("id"))
    stmt = tbl.update().where(tbl.c.id == session_id).values(**fields)
    await db.execute(stmt)
    await db.commit()


def _row_to_response(row: Any) -> SessionResponse:
    feedback_raw = row["feedback"]
    if isinstance(feedback_raw, str):
        import json as _json
        feedback_raw = _json.loads(feedback_raw)
    return SessionResponse(
        id=row["id"],
        direction=row["direction"],
        language=row["language"],
        status=row["status"],
        questions_count=row["questions_count"] or 0,
        duration_seconds=row["duration_seconds"],
        overall_score=row["overall_score"],
        feedback=feedback_raw,
        created_at=row["created_at"],
        started_at=row["started_at"],
        ended_at=row["ended_at"],
    )


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


@router.post("/sessions", response_model=SessionResponse, status_code=status.HTTP_201_CREATED)
async def create_session(
    body: CreateSessionRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SessionResponse:
    """Create a new interview session."""
    if body.direction not in _VALID_DIRECTIONS:
        raise HTTPException(400, f"Invalid direction. Must be one of: {_VALID_DIRECTIONS}")
    if body.language not in _VALID_LANGUAGES:
        raise HTTPException(400, "Language must be 'ru' or 'en'")

    session_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    import json as _json

    row = {
        "id": session_id,
        "user_id": current_user.id,
        "direction": body.direction,
        "language": body.language,
        "status": "created",
        "questions_count": 0,
        "transcript": _json.dumps([]),
        "created_at": now,
    }
    await _insert_session(db, row)
    db_row = await _get_session_row(db, session_id, current_user.id)
    return _row_to_response(db_row)


@router.get("/sessions", response_model=SessionListResponse)
async def list_sessions(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SessionListResponse:
    """List all interview sessions for the current user."""
    result = await db.execute(
        text(
            "SELECT * FROM interview_sessions WHERE user_id = :uid "
            "ORDER BY created_at DESC LIMIT 50"
        ),
        {"uid": current_user.id},
    )
    rows = result.mappings().all()
    sessions = [_row_to_response(r) for r in rows]
    return SessionListResponse(sessions=sessions, total=len(sessions))


@router.get("/sessions/{session_id}", response_model=SessionResponse)
async def get_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SessionResponse:
    """Get a single interview session."""
    row = await _get_session_row(db, session_id, current_user.id)
    if not row:
        raise HTTPException(404, "Session not found")
    return _row_to_response(row)


@router.post("/sessions/{session_id}/realtime-token", response_model=RealtimeTokenResponse)
@limiter.limit("5/minute")
async def get_realtime_token(
    request: Request,
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> RealtimeTokenResponse:
    """Generate an ephemeral token for OpenAI Realtime API (WebRTC)."""
    row = await _get_session_row(db, session_id, current_user.id)
    if not row:
        raise HTTPException(404, "Session not found")
    if row["status"] not in ("created", "active"):
        raise HTTPException(400, "Session is already completed or cancelled")

    onboarding = _parse_json_field(current_user.onboarding)
    resume_text = getattr(current_user, "resume_text", None)

    result = await interview_ai_service.create_realtime_session(
        direction=row["direction"],
        language=row["language"],
        resume_text=resume_text,
        onboarding=onboarding,
    )

    await _update_session(db, session_id, {
        "status": "active",
        "started_at": datetime.now(timezone.utc),
    })

    return RealtimeTokenResponse(
        session_id=session_id,
        ephemeral_token=result["ephemeral_token"],
        model=interview_ai_service.REALTIME_MODEL,
        instructions=result["instructions"],
    )


@router.post("/sessions/{session_id}/save-transcript")
async def save_transcript(
    session_id: str,
    body: SaveTranscriptRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, str]:
    """Periodically save the current transcript."""
    row = await _get_session_row(db, session_id, current_user.id)
    if not row:
        raise HTTPException(404, "Session not found")

    import json as _json
    transcript_json = _json.dumps([m.model_dump() for m in body.messages])
    await _update_session(db, session_id, {
        "transcript": transcript_json,
        "questions_count": body.questions_count,
    })
    return {"status": "saved"}


@router.post("/sessions/{session_id}/complete", response_model=SessionResponse)
async def complete_session(
    session_id: str,
    body: CompleteSessionRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SessionResponse:
    """Complete a session and generate AI feedback."""
    import json as _json

    row = await _get_session_row(db, session_id, current_user.id)
    if not row:
        raise HTTPException(404, "Session not found")
    if row["status"] == "completed":
        return _row_to_response(row)
    if row["status"] == "cancelled":
        raise HTTPException(400, "Cannot complete a cancelled session")

    onboarding = _parse_json_field(current_user.onboarding)
    messages = [m.model_dump() for m in body.messages]

    try:
        feedback = await interview_ai_service.generate_feedback(
            messages=messages,
            direction=row["direction"],
            language=row["language"],
            onboarding=onboarding,
        )
    except Exception:
        logger.exception("Feedback generation failed for session %s", session_id)
        feedback = interview_ai_service.get_default_feedback(row["language"])

    await _update_session(db, session_id, {
        "status": "completed",
        "ended_at": datetime.now(timezone.utc),
        "duration_seconds": body.duration_seconds,
        "questions_count": body.questions_count,
        "transcript": _json.dumps(messages),
        "feedback": _json.dumps(feedback),
        "overall_score": feedback.get("overall_score"),
    })

    updated = await _get_session_row(db, session_id, current_user.id)
    return _row_to_response(updated)


@router.get("/sessions/{session_id}/report")
async def download_report(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Generate and stream the PDF report."""
    row = await _get_session_row(db, session_id, current_user.id)
    if not row:
        raise HTTPException(404, "Session not found")
    if row["status"] != "completed":
        raise HTTPException(400, "Session must be completed before downloading report")

    import json as _json
    feedback = row["feedback"]
    if isinstance(feedback, str):
        feedback = _json.loads(feedback)
    if not feedback:
        raise HTTPException(400, "No feedback available")

    pdf_bytes = interview_pdf_service.generate_pdf_report(
        session_id=session_id,
        direction=row["direction"],
        language=row["language"],
        feedback=feedback,
        candidate_name=current_user.name or "Candidate",
        created_at=row["created_at"],
    )
    filename = f"interview_report_{session_id[:8]}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def cancel_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    """Cancel an in-progress session or delete a completed one."""
    row = await _get_session_row(db, session_id, current_user.id)
    if not row:
        raise HTTPException(404, "Session not found")
    if row["status"] == "completed":
        await db.execute(
            text("DELETE FROM interview_sessions WHERE id = :id AND user_id = :uid"),
            {"id": session_id, "uid": str(current_user.id)},
        )
        await db.commit()
        return
    await _update_session(db, session_id, {"status": "cancelled"})


# ---------------------------------------------------------------------------
# Utility
# ---------------------------------------------------------------------------


def _parse_json_field(value: Any) -> Any:
    """Parse a JSON string field from the DB if needed."""
    if isinstance(value, str):
        import json as _json
        try:
            return _json.loads(value)
        except Exception:
            return None
    return value
