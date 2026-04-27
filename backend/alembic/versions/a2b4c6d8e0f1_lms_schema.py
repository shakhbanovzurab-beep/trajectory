"""LMS module: courses, lessons, steps, enrollments, progress, submissions.

Revision ID: a2b4c6d8e0f1
Revises: b9d1e3f5a7c8
Create Date: 2026-04-22
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "a2b4c6d8e0f1"
down_revision: Union[str, None] = "b9d1e3f5a7c8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _create_courses_tree() -> None:
    op.create_table(
        "lms_courses",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("slug", sa.String(80), nullable=False, unique=True),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("subtitle", sa.String(400), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("cover_url", sa.String(), nullable=True),
        sa.Column("tags", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("difficulty", sa.String(20), nullable=False, server_default="intermediate"),
        sa.Column("duration_hours", sa.Integer(), nullable=False, server_default="20"),
        sa.Column("status", sa.String(20), nullable=False, server_default="draft"),
        sa.Column("is_pro_only", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="100"),
        sa.Column(
            "created_by", sa.String(),
            sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now()),
        sa.Column("published_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_lms_courses_slug", "lms_courses", ["slug"], unique=True)
    op.create_table(
        "lms_modules",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "course_id", sa.Integer(),
            sa.ForeignKey("lms_courses.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("slug", sa.String(80), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="100"),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
        sa.UniqueConstraint("course_id", "slug", name="uq_lms_module_slug"),
    )
    op.create_index("ix_lms_modules_course_id", "lms_modules", ["course_id"])


def _create_lessons_steps() -> None:
    op.create_table(
        "lms_lessons",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "module_id", sa.Integer(),
            sa.ForeignKey("lms_modules.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("slug", sa.String(80), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="100"),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
        sa.UniqueConstraint("module_id", "slug", name="uq_lms_lesson_slug"),
    )
    op.create_index("ix_lms_lessons_module_id", "lms_lessons", ["module_id"])
    op.create_table(
        "lms_steps",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "lesson_id", sa.Integer(),
            sa.ForeignKey("lms_lessons.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("slug", sa.String(80), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("step_type", sa.String(20), nullable=False),
        sa.Column("content", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="100"),
        sa.Column("xp_reward", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("estimated_minutes", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("is_graded", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("requires_mentor", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now()),
        sa.UniqueConstraint("lesson_id", "slug", name="uq_lms_step_slug"),
    )
    op.create_index("ix_lms_steps_lesson_id", "lms_steps", ["lesson_id"])


def _create_cohorts_enrollments() -> None:
    op.create_table(
        "lms_cohorts",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "course_id", sa.Integer(),
            sa.ForeignKey("lms_courses.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("slug", sa.String(80), nullable=False),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column(
            "channel_id", sa.Integer(),
            sa.ForeignKey("channels.id", ondelete="SET NULL"), nullable=True,
        ),
        sa.Column("starts_at", sa.DateTime(), nullable=True),
        sa.Column("ends_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
        sa.UniqueConstraint("course_id", "slug", name="uq_lms_cohort_slug"),
    )
    op.create_index("ix_lms_cohorts_course_id", "lms_cohorts", ["course_id"])
    op.create_table(
        "lms_enrollments",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "user_id", sa.String(),
            sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column(
            "course_id", sa.Integer(),
            sa.ForeignKey("lms_courses.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column(
            "cohort_id", sa.Integer(),
            sa.ForeignKey("lms_cohorts.id", ondelete="SET NULL"), nullable=True,
        ),
        sa.Column("status", sa.String(20), nullable=False, server_default="active"),
        sa.Column("enrolled_at", sa.DateTime(), server_default=sa.func.now()),
        sa.Column("completed_at", sa.DateTime(), nullable=True),
        sa.UniqueConstraint("user_id", "course_id", name="uq_lms_enrollment"),
    )
    op.create_index("ix_lms_enrollments_user_id", "lms_enrollments", ["user_id"])
    op.create_index("ix_lms_enrollments_course_id", "lms_enrollments", ["course_id"])


def _create_progress_submissions() -> None:
    op.create_table(
        "lms_progress",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "enrollment_id", sa.Integer(),
            sa.ForeignKey("lms_enrollments.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column(
            "step_id", sa.Integer(),
            sa.ForeignKey("lms_steps.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("state", sa.String(20), nullable=False, server_default="not_started"),
        sa.Column("score", sa.Integer(), nullable=True),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("data", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("started_at", sa.DateTime(), nullable=True),
        sa.Column("completed_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now()),
        sa.UniqueConstraint("enrollment_id", "step_id", name="uq_lms_progress"),
    )
    op.create_index("ix_lms_progress_enrollment_id", "lms_progress", ["enrollment_id"])
    op.create_table(
        "lms_submissions",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "enrollment_id", sa.Integer(),
            sa.ForeignKey("lms_enrollments.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column(
            "step_id", sa.Integer(),
            sa.ForeignKey("lms_steps.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column(
            "user_id", sa.String(),
            sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
        sa.Column("content", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("artifact_s3_key", sa.String(), nullable=True),
        sa.Column("auto_grade_result", postgresql.JSONB(), nullable=True),
        sa.Column(
            "mentor_id", sa.String(),
            sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True,
        ),
        sa.Column("mentor_feedback", sa.Text(), nullable=True),
        sa.Column("sla_deadline", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
        sa.Column("reviewed_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_lms_submissions_enrollment_id", "lms_submissions", ["enrollment_id"])
    op.create_index("ix_lms_submissions_user_id", "lms_submissions", ["user_id"])
    op.create_index("ix_lms_submissions_mentor_id", "lms_submissions", ["mentor_id"])
    op.create_index("ix_lms_submissions_created_at", "lms_submissions", ["created_at"])


def _create_mentors_authors_comments() -> None:
    op.create_table(
        "lms_mentor_assignments",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "cohort_id", sa.Integer(),
            sa.ForeignKey("lms_cohorts.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column(
            "user_id", sa.String(),
            sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("role", sa.String(20), nullable=False, server_default="primary"),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
        sa.UniqueConstraint("cohort_id", "user_id", name="uq_lms_mentor_assign"),
    )
    op.create_table(
        "lms_course_authors",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "course_id", sa.Integer(),
            sa.ForeignKey("lms_courses.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column(
            "user_id", sa.String(),
            sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("role", sa.String(20), nullable=False, server_default="owner"),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
        sa.UniqueConstraint("course_id", "user_id", name="uq_lms_course_author"),
    )
    op.create_table(
        "lms_review_comments",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "submission_id", sa.Integer(),
            sa.ForeignKey("lms_submissions.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column(
            "author_id", sa.String(),
            sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True,
        ),
        sa.Column("file_path", sa.String(), nullable=True),
        sa.Column("line_number", sa.Integer(), nullable=True),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
    )
    op.create_index(
        "ix_lms_review_comments_submission_id",
        "lms_review_comments", ["submission_id"],
    )


def _create_certs_stats_events() -> None:
    op.create_table(
        "lms_certificates",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "user_id", sa.String(),
            sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column(
            "course_id", sa.Integer(),
            sa.ForeignKey("lms_courses.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("certificate_code", sa.String(32), nullable=False, unique=True),
        sa.Column("pdf_s3_key", sa.String(), nullable=True),
        sa.Column("issued_at", sa.DateTime(), server_default=sa.func.now()),
        sa.UniqueConstraint("user_id", "course_id", name="uq_lms_certificate"),
    )
    op.create_table(
        "lms_user_stats",
        sa.Column(
            "user_id", sa.String(),
            sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True,
        ),
        sa.Column("total_xp", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("current_streak_days", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("longest_streak_days", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_activity_date", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), server_default=sa.func.now()),
    )
    op.create_table(
        "lms_events",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "user_id", sa.String(),
            sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True,
        ),
        sa.Column("event_type", sa.String(50), nullable=False),
        sa.Column("entity_type", sa.String(30), nullable=True),
        sa.Column("entity_id", sa.Integer(), nullable=True),
        sa.Column("meta", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("created_at", sa.DateTime(), server_default=sa.func.now()),
    )
    op.create_index("ix_lms_events_user_id", "lms_events", ["user_id"])
    op.create_index("ix_lms_events_event_type", "lms_events", ["event_type"])
    op.create_index("ix_lms_events_created_at", "lms_events", ["created_at"])


def upgrade() -> None:
    _create_courses_tree()
    _create_lessons_steps()
    _create_cohorts_enrollments()
    _create_progress_submissions()
    _create_mentors_authors_comments()
    _create_certs_stats_events()


def downgrade() -> None:
    for table in [
        "lms_events", "lms_user_stats", "lms_certificates",
        "lms_review_comments", "lms_course_authors", "lms_mentor_assignments",
        "lms_submissions", "lms_progress", "lms_enrollments", "lms_cohorts",
        "lms_steps", "lms_lessons", "lms_modules", "lms_courses",
    ]:
        op.drop_table(table)
