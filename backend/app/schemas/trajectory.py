"""Pydantic schemas for «Моя траектория» — the profile-driven skill graph.

The graph payload follows the production spec strictly: nodes (skills with
prerequisites/XP/outcome), prerequisite edges, stages, portfolio projects and a
career outcome. ``TrajectoryGraph`` validates the LLM output; ``TrajectoryOut``
shapes a stored version for the API.
"""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class TrajectoryNode(BaseModel):
    id: str = Field(..., min_length=1, max_length=120)
    title: str = Field(..., min_length=1, max_length=200)
    category: str = Field(..., max_length=80)
    level: int = Field(1, ge=1, le=5)
    xp_required: int = Field(0, ge=0)
    prerequisites: list[str] = Field(default_factory=list)
    related_skills: list[str] = Field(default_factory=list)
    outcome: str = Field("", max_length=600)
    importance: str = Field("", max_length=1200)
    resources: list[str] = Field(default_factory=list)
    deprecated: bool = False


class TrajectoryEdge(BaseModel):
    from_: str = Field(..., alias="from", min_length=1)
    to: str = Field(..., min_length=1)
    type: str = Field("prerequisite", max_length=40)

    model_config = ConfigDict(populate_by_name=True)


class TrajectoryStage(BaseModel):
    name: str = Field(..., max_length=80)
    description: str = Field("", max_length=600)
    node_ids: list[str] = Field(default_factory=list)


class TrajectoryProject(BaseModel):
    name: str = Field(..., max_length=200)
    description: str = Field("", max_length=1000)
    skills_applied: list[str] = Field(default_factory=list)
    tools_used: list[str] = Field(default_factory=list)
    result: str = Field("", max_length=600)


class CareerOutcome(BaseModel):
    job_titles: list[str] = Field(default_factory=list)
    industry_paths: list[str] = Field(default_factory=list)
    final_capabilities: str = Field("", max_length=1000)


class TrajectoryGraph(BaseModel):
    """Validates the raw LLM output before it is persisted as a version."""

    trajectory_name: str = Field("", max_length=200)
    target_role: str = Field("", max_length=120)
    summary: str = Field("", max_length=2000)
    nodes: list[TrajectoryNode] = Field(default_factory=list)
    edges: list[TrajectoryEdge] = Field(default_factory=list)
    stages: list[TrajectoryStage] = Field(default_factory=list)
    projects: list[TrajectoryProject] = Field(default_factory=list)
    career_outcome: CareerOutcome = Field(default_factory=CareerOutcome)

    model_config = ConfigDict(populate_by_name=True)


class GenerateTrajectoryIn(BaseModel):
    target_role: str | None = Field(None, max_length=120)
    force_rebuild: bool = False


class TrajectoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    group_id: str
    version: int
    based_on_version: int | None
    status: str
    change_type: str
    target_role: str | None
    model: str
    payload: dict
    xp_snapshot: dict
    xp_total: int = 0
    professional_level: str = ""
    created_at: datetime


class TrajectoryVersionOut(BaseModel):
    """Lightweight history entry (no payload) for the version selector."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    version: int
    status: str
    change_type: str
    target_role: str | None
    created_at: datetime
