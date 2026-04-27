"""Pydantic schemas for the interview trainer feature."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel


# ---------------------------------------------------------------------------
# Enums (as string literals for simplicity)
# ---------------------------------------------------------------------------

DIRECTIONS = [
    "data_science",
    "ml_engineering",
    "data_analytics",
    "mlops_devops",
    "data_engineering",
    "nlp_llm",
    "computer_vision",
]

LANGUAGES = ["ru", "en"]
STATUSES = ["created", "active", "completed", "cancelled"]


# ---------------------------------------------------------------------------
# Request schemas
# ---------------------------------------------------------------------------


class CreateSessionRequest(BaseModel):
    direction: str
    language: str = "ru"


class TranscriptMessage(BaseModel):
    role: str  # "interviewer" | "candidate"
    content: str
    timestamp: Optional[str] = None


class SaveTranscriptRequest(BaseModel):
    messages: List[TranscriptMessage]
    questions_count: int = 0


class CompleteSessionRequest(BaseModel):
    messages: List[TranscriptMessage]
    questions_count: int = 0
    duration_seconds: int = 0


# ---------------------------------------------------------------------------
# Skill score in feedback
# ---------------------------------------------------------------------------


class SkillScore(BaseModel):
    name: str
    score: float  # 0–10


# ---------------------------------------------------------------------------
# Feedback schema (stored as JSON in DB)
# ---------------------------------------------------------------------------


class InterviewFeedback(BaseModel):
    overall_level: str
    overall_score: float
    summary: str
    strengths: List[str]
    weaknesses: List[str]
    recommendations: List[str]
    skill_scores: List[SkillScore]
    voice_feedback: str


# ---------------------------------------------------------------------------
# Response schemas
# ---------------------------------------------------------------------------


class SessionResponse(BaseModel):
    id: str
    direction: str
    language: str
    status: str
    questions_count: int
    duration_seconds: Optional[int]
    overall_score: Optional[float]
    feedback: Optional[Dict[str, Any]]
    created_at: datetime
    started_at: Optional[datetime]
    ended_at: Optional[datetime]

    model_config = {"from_attributes": True}


class RealtimeTokenResponse(BaseModel):
    session_id: str
    ephemeral_token: str
    model: str
    instructions: str


class SessionListResponse(BaseModel):
    sessions: List[SessionResponse]
    total: int
