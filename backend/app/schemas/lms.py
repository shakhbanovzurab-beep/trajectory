"""Pydantic schemas for LMS module."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field

STEP_TYPES = {
    "video", "block", "quiz", "table",
    "python", "sql", "notebook", "project", "code_snippet", "git_task",
}
QUIZ_MODES = {"single", "multi", "text", "match"}
COURSE_STATUSES = {"draft", "review", "published", "archived"}


class CourseOut(BaseModel):
    id: int
    slug: str
    title: str
    subtitle: str | None = None
    description: str | None = None
    cover_url: str | None = None
    tags: list[str] = []
    difficulty: str
    duration_hours: int
    status: str
    is_pro_only: bool
    modules_count: int = 0
    steps_count: int = 0
    published_at: datetime | None = None

    model_config = {"from_attributes": True}


class CourseCreate(BaseModel):
    slug: str = Field(min_length=3, max_length=80, pattern=r"^[a-z0-9-]+$")
    title: str = Field(min_length=3, max_length=200)
    subtitle: str | None = Field(default=None, max_length=400)
    description: str | None = None
    cover_url: str | None = None
    tags: list[str] = []
    difficulty: str = "intermediate"
    duration_hours: int = Field(default=20, ge=1, le=500)
    is_pro_only: bool = True


class CourseUpdate(BaseModel):
    title: str | None = None
    subtitle: str | None = None
    description: str | None = None
    cover_url: str | None = None
    tags: list[str] | None = None
    difficulty: str | None = None
    duration_hours: int | None = None
    is_pro_only: bool | None = None
    status: str | None = None


class ModuleCreate(BaseModel):
    slug: str = Field(min_length=1, max_length=80, pattern=r"^[a-z0-9-]+$")
    title: str = Field(min_length=1, max_length=200)
    description: str | None = None
    sort_order: int = 100


class ModuleOut(BaseModel):
    id: int
    slug: str
    title: str
    description: str | None = None
    sort_order: int

    model_config = {"from_attributes": True}


class ModuleUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    sort_order: int | None = Field(default=None, ge=0, le=1_000_000)


class LessonUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    summary: str | None = None
    sort_order: int | None = Field(default=None, ge=0, le=1_000_000)


class LessonCreate(BaseModel):
    slug: str = Field(min_length=1, max_length=80, pattern=r"^[a-z0-9-]+$")
    title: str = Field(min_length=1, max_length=200)
    summary: str | None = None
    sort_order: int = 100


class LessonOut(BaseModel):
    id: int
    slug: str
    title: str
    summary: str | None = None
    sort_order: int

    model_config = {"from_attributes": True}


class StepCreate(BaseModel):
    slug: str = Field(min_length=1, max_length=80, pattern=r"^[a-z0-9-]+$")
    title: str = Field(min_length=1, max_length=200)
    step_type: str
    content: dict[str, Any] = {}
    sort_order: int = 100
    xp_reward: int = Field(default=10, ge=0, le=1000)
    estimated_minutes: int = Field(default=10, ge=1, le=600)
    is_graded: bool = False
    requires_mentor: bool = False


class StepUpdate(BaseModel):
    title: str | None = None
    content: dict[str, Any] | None = None
    sort_order: int | None = None
    xp_reward: int | None = None
    estimated_minutes: int | None = None
    is_graded: bool | None = None
    requires_mentor: bool | None = None


class StepOut(BaseModel):
    id: int
    slug: str
    title: str
    step_type: str
    content: dict[str, Any]
    sort_order: int
    xp_reward: int
    estimated_minutes: int
    is_graded: bool
    requires_mentor: bool
    progress: dict[str, Any] | None = None

    model_config = {"from_attributes": True}


class CourseTreeOut(BaseModel):
    """Course with nested modules/lessons/steps — for runtime TOC."""

    course: CourseOut
    modules: list[dict[str, Any]] = []
    enrollment_id: int | None = None
    next_step_id: int | None = None


class EnrollmentOut(BaseModel):
    id: int
    course_id: int
    course_slug: str
    course_title: str
    status: str
    enrolled_at: datetime
    completed_at: datetime | None = None
    completed_steps: int = 0
    total_steps: int = 0
    percent_complete: int = 0

    model_config = {"from_attributes": True}


class ProgressUpdate(BaseModel):
    state: str = Field(pattern=r"^(in_progress|completed|failed)$")
    score: int | None = Field(default=None, ge=0, le=100)
    data: dict[str, Any] = {}


class QuizAnswer(BaseModel):
    step_id: int
    answers: dict[str, Any]


class CodeTaskSubmit(BaseModel):
    step_id: int
    code: str = Field(max_length=200_000)
    test_results: dict[str, Any] = {}
    passed: bool = False


class ProjectSubmit(BaseModel):
    step_id: int
    artifact_s3_key: str | None = None
    notes: str | None = Field(default=None, max_length=5000)


class ReviewCommentCreate(BaseModel):
    file_path: str | None = None
    line_number: int | None = None
    cell_index: int | None = None
    body: str = Field(min_length=1, max_length=5000)


class ReviewCommentOut(BaseModel):
    id: int
    author_id: str | None
    author_name: str | None = None
    file_path: str | None
    line_number: int | None
    cell_index: int | None = None
    body: str
    created_at: datetime

    model_config = {"from_attributes": True}


class SubmissionOut(BaseModel):
    id: int
    step_id: int
    step_title: str
    user_id: str
    user_name: str | None = None
    status: str
    content: dict[str, Any]
    artifact_s3_key: str | None
    auto_grade_result: dict[str, Any] | None
    mentor_id: str | None
    mentor_feedback: str | None
    sla_deadline: datetime | None
    created_at: datetime
    reviewed_at: datetime | None

    model_config = {"from_attributes": True}


class MentorDecision(BaseModel):
    status: str = Field(pattern=r"^(approved|rejected)$")
    feedback: str | None = Field(default=None, max_length=10_000)


class UserStatsOut(BaseModel):
    total_xp: int = 0
    current_streak_days: int = 0
    longest_streak_days: int = 0
    last_activity_date: datetime | None = None


class CertificateOut(BaseModel):
    id: int
    course_id: int
    course_title: str
    certificate_code: str
    issued_at: datetime
    verify_url: str

    model_config = {"from_attributes": True}


class NoteCreate(BaseModel):
    step_id: int
    text: str = Field(min_length=1, max_length=10_000)
    context: str | None = Field(default=None, max_length=5_000)


class NoteOut(BaseModel):
    id: int
    course_id: int
    step_id: int
    step_title: str | None = None
    text: str
    context: str | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class SQLRunRequest(BaseModel):
    step_id: int
    query: str = Field(min_length=1, max_length=20_000)


class SQLSubmitRequest(BaseModel):
    step_id: int
    query: str = Field(min_length=1, max_length=20_000)


class QuizCheckRequest(BaseModel):
    step_id: int
    answers: dict[str, Any]


class QuizOptionVerdict(BaseModel):
    id: str
    state: str
    explanation: str | None = None


class QuizCheckResponse(BaseModel):
    passed: bool
    score: int
    options: list[QuizOptionVerdict] = []
    banner: str | None = None
    xp_gain: int = 0
    certificate_code: str | None = None


class SqlSchemaColumn(BaseModel):
    name: str
    type: str


class SqlSchemaTable(BaseModel):
    name: str
    columns: list[SqlSchemaColumn] = []


class SqlSchemaNamespace(BaseModel):
    name: str
    tables: list[SqlSchemaTable] = []


class SqlSchemaResponse(BaseModel):
    schemas: list[SqlSchemaNamespace] = []


class AIExplainRequest(BaseModel):
    step_id: int
    fragment: str = Field(min_length=1, max_length=4_000)
    context: str | None = Field(default=None, max_length=6_000)
    question: str | None = Field(default=None, max_length=800)


class AIExplainResponse(BaseModel):
    answer: str


class CohortCreate(BaseModel):
    slug: str = Field(min_length=1, max_length=80, pattern=r"^[a-z0-9-]+$")
    name: str = Field(min_length=1, max_length=200)
    starts_at: datetime | None = None
    ends_at: datetime | None = None


class CohortOut(BaseModel):
    id: int
    course_id: int
    slug: str
    name: str
    channel_id: int | None
    starts_at: datetime | None
    ends_at: datetime | None

    model_config = {"from_attributes": True}
