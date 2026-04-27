"""LMS expansion: autograder, git-tasks, peer-review, plagiarism, versioning,
media library, threaded review comments, analytics hooks.

Revision ID: f8a1b2c3d4e5
Revises: e5f7a9b1c3d2
Create Date: 2026-04-24
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "f8a1b2c3d4e5"
down_revision: Union[str, None] = "e5f7a9b1c3d2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _create_grader_jobs() -> None:
    op.create_table(
        "lms_grader_jobs",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "submission_id", sa.Integer(),
            sa.ForeignKey("lms_submissions.id", ondelete="CASCADE"),
            nullable=False, index=True,
        ),
        sa.Column("language", sa.String(20), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="queued"),
        sa.Column("stdout", sa.Text(), nullable=True),
        sa.Column("stderr", sa.Text(), nullable=True),
        sa.Column("exit_code", sa.Integer(), nullable=True),
        sa.Column("runtime_ms", sa.Integer(), nullable=True),
        sa.Column("memory_kb", sa.Integer(), nullable=True),
        sa.Column("verdict", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("queued_at", sa.DateTime(), server_default=sa.func.now()),
        sa.Column("started_at", sa.DateTime(), nullable=True),
        sa.Column("finished_at", sa.DateTime(), nullable=True, index=True),
    )


def _create_git_repos() -> None:
    op.create_table(
        "lms_git_repos",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "enrollment_id", sa.Integer(),
            sa.ForeignKey("lms_enrollments.id", ondelete="CASCADE"),
            nullable=False, index=True,
        ),
        sa.Column(
            "step_id", sa.Integer(),
            sa.ForeignKey("lms_steps.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("repo_path", sa.String(), nullable=False),
        sa.Column("clone_url", sa.String(), nullable=False),
        sa.Column("default_branch", sa.String(40), nullable=False, server_default="main"),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
        sa.UniqueConstraint("enrollment_id", "step_id", name="uq_lms_git_repo"),
    )


def _create_peer_assignments() -> None:
    op.create_table(
        "lms_peer_assignments",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "submission_id", sa.Integer(),
            sa.ForeignKey("lms_submissions.id", ondelete="CASCADE"),
            nullable=False, index=True,
        ),
        sa.Column(
            "reviewer_id", sa.String(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False, index=True,
        ),
        sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
        sa.Column(
            "rubric_scores", postgresql.JSONB(astext_type=sa.Text()),
            nullable=False, server_default="{}",
        ),
        sa.Column("overall_score", sa.Integer(), nullable=True),
        sa.Column("feedback", sa.Text(), nullable=True),
        sa.Column("due_at", sa.DateTime(), nullable=True),
        sa.Column("assigned_at", sa.DateTime(), server_default=sa.func.now()),
        sa.Column("submitted_at", sa.DateTime(), nullable=True),
        sa.UniqueConstraint("submission_id", "reviewer_id", name="uq_lms_peer_assign"),
    )


def _create_plagiarism_matches() -> None:
    op.create_table(
        "lms_plagiarism_matches",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "step_id", sa.Integer(),
            sa.ForeignKey("lms_steps.id", ondelete="CASCADE"),
            nullable=False, index=True,
        ),
        sa.Column(
            "submission_a_id", sa.Integer(),
            sa.ForeignKey("lms_submissions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "submission_b_id", sa.Integer(),
            sa.ForeignKey("lms_submissions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("similarity", sa.Integer(), nullable=False),
        sa.Column("method", sa.String(20), nullable=False, server_default="winnowing"),
        sa.Column("reviewed", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), index=True),
        sa.UniqueConstraint(
            "submission_a_id", "submission_b_id", name="uq_lms_plagiarism_pair",
        ),
    )


def _create_step_versions() -> None:
    op.create_table(
        "lms_step_versions",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "step_id", sa.Integer(),
            sa.ForeignKey("lms_steps.id", ondelete="CASCADE"),
            nullable=False, index=True,
        ),
        sa.Column("label", sa.String(80), nullable=False),
        sa.Column("content", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("weight", sa.Integer(), nullable=False, server_default="100"),
        sa.Column("is_control", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column(
            "created_by", sa.String(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
        sa.Column("archived_at", sa.DateTime(), nullable=True),
    )
    op.create_table(
        "lms_step_exposures",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "step_id", sa.Integer(),
            sa.ForeignKey("lms_steps.id", ondelete="CASCADE"),
            nullable=False, index=True,
        ),
        sa.Column(
            "user_id", sa.String(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False, index=True,
        ),
        sa.Column(
            "version_id", sa.Integer(),
            sa.ForeignKey("lms_step_versions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("assigned_at", sa.DateTime(), server_default=sa.func.now()),
        sa.UniqueConstraint("step_id", "user_id", name="uq_lms_step_exposure"),
    )


def _create_media() -> None:
    op.create_table(
        "lms_media",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "course_id", sa.Integer(),
            sa.ForeignKey("lms_courses.id", ondelete="CASCADE"),
            nullable=False, index=True,
        ),
        sa.Column(
            "uploaded_by", sa.String(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("s3_key", sa.String(), nullable=False, unique=True),
        sa.Column("mime_type", sa.String(80), nullable=False),
        sa.Column("byte_size", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("filename", sa.String(255), nullable=False),
        sa.Column("alt", sa.String(400), nullable=True),
        sa.Column("width", sa.Integer(), nullable=True),
        sa.Column("height", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now(), index=True),
    )


def _alter_review_and_submission() -> None:
    op.add_column(
        "lms_review_comments",
        sa.Column(
            "parent_id", sa.Integer(),
            sa.ForeignKey("lms_review_comments.id", ondelete="CASCADE"),
            nullable=True,
        ),
    )
    op.add_column(
        "lms_review_comments",
        sa.Column("resolved_at", sa.DateTime(), nullable=True),
    )
    op.add_column(
        "lms_review_comments",
        sa.Column(
            "resolved_by", sa.String(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "lms_submissions",
        sa.Column(
            "grader_status", sa.String(20), nullable=False, server_default="none",
        ),
    )
    op.add_column(
        "lms_submissions",
        sa.Column("runtime_ms", sa.Integer(), nullable=True),
    )


def upgrade() -> None:
    _create_grader_jobs()
    _create_git_repos()
    _create_peer_assignments()
    _create_plagiarism_matches()
    _create_step_versions()
    _create_media()
    _alter_review_and_submission()


def _drop_alter_review_and_submission() -> None:
    op.drop_column("lms_submissions", "runtime_ms")
    op.drop_column("lms_submissions", "grader_status")
    op.drop_column("lms_review_comments", "resolved_by")
    op.drop_column("lms_review_comments", "resolved_at")
    op.drop_column("lms_review_comments", "parent_id")


def downgrade() -> None:
    _drop_alter_review_and_submission()
    op.drop_table("lms_media")
    op.drop_table("lms_step_exposures")
    op.drop_table("lms_step_versions")
    op.drop_table("lms_plagiarism_matches")
    op.drop_table("lms_peer_assignments")
    op.drop_table("lms_git_repos")
    op.drop_table("lms_grader_jobs")
