"""Extended LMS schemas: grader, git, peer-review, plagiarism,
step versions, media, threaded review comments, analytics."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

GRADER_STATUS = Literal["queued", "running", "done", "error"]
PEER_STATUS = Literal["pending", "in_progress", "submitted", "cancelled"]


class GraderSubmitIn(BaseModel):
    code: str = Field(min_length=1, max_length=200_000)
    language: Literal["python", "sql"] = "python"
    stdin: str | None = Field(default=None, max_length=50_000)


class GraderJobOut(BaseModel):
    id: int
    submission_id: int
    language: str
    status: str
    stdout: str | None = None
    stderr: str | None = None
    exit_code: int | None = None
    runtime_ms: int | None = None
    verdict: dict[str, Any] | None = None
    queued_at: datetime
    finished_at: datetime | None = None

    model_config = {"from_attributes": True}


class GitRepoInfo(BaseModel):
    repo_id: int
    clone_url: str
    default_branch: str
    instructions: str | None = None


class GitVerifyResult(BaseModel):
    ok: bool
    checks: list[dict[str, Any]]
    hint: str | None = None


class PeerAssignmentOut(BaseModel):
    id: int
    submission_id: int
    step_id: int
    step_title: str
    status: str
    due_at: datetime | None = None
    assigned_at: datetime
    submitted_at: datetime | None = None
    overall_score: int | None = None

    model_config = {"from_attributes": True}


class RubricCriterion(BaseModel):
    key: str = Field(min_length=1, max_length=40)
    label: str = Field(min_length=1, max_length=120)
    max_score: int = Field(ge=1, le=10)


class PeerReviewIn(BaseModel):
    rubric_scores: dict[str, int]
    feedback: str = Field(min_length=1, max_length=5000)


class PlagiarismMatchOut(BaseModel):
    id: int
    step_id: int
    submission_a_id: int
    submission_b_id: int
    user_a_id: str
    user_b_id: str
    similarity: int
    reviewed: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class StepVersionCreate(BaseModel):
    label: str = Field(min_length=1, max_length=80)
    content: dict[str, Any]
    weight: int = Field(default=100, ge=0, le=1000)
    is_control: bool = False


class StepVersionOut(BaseModel):
    id: int
    step_id: int
    label: str
    content: dict[str, Any]
    weight: int
    is_control: bool
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class StepVersionMetrics(BaseModel):
    version_id: int
    label: str
    weight: int
    users_exposed: int
    users_completed: int
    avg_score: float | None
    completion_rate: float


class MediaOut(BaseModel):
    id: int
    course_id: int
    s3_key: str
    url: str
    mime_type: str
    byte_size: int
    filename: str
    alt: str | None = None
    width: int | None = None
    height: int | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class ReviewCommentCreate(BaseModel):
    body: str = Field(min_length=1, max_length=10_000)
    file_path: str | None = None
    line_number: int | None = Field(default=None, ge=0, le=100_000)
    cell_index: int | None = Field(default=None, ge=0, le=1_000)
    parent_id: int | None = None


class ReviewCommentOut(BaseModel):
    id: int
    submission_id: int
    author_id: str | None
    author_name: str | None
    parent_id: int | None
    file_path: str | None
    line_number: int | None
    cell_index: int | None
    body: str
    resolved_at: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


class StepFunnelPoint(BaseModel):
    step_id: int
    step_title: str
    step_type: str
    enrolled: int
    started: int
    completed: int
    avg_attempts: float
    avg_minutes: float | None


class CourseAnalytics(BaseModel):
    course_id: int
    course_slug: str
    enrollments_total: int
    enrollments_active: int
    enrollments_completed: int
    completion_rate: float
    funnel: list[StepFunnelPoint]
    plagiarism_flags: int
    avg_time_to_complete_days: float | None
