"""Add vacancies + applications tables.

Revision ID: 20260425_0900
Revises: 20260425_0700
Create Date: 2026-04-25 09:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "20260425_0900"
down_revision: str | Sequence[str] | None = "20260425_0700"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    vacancy_format = postgresql.ENUM(
        "online", "office", "hybrid", name="vacancy_format", create_type=False
    )
    vacancy_status = postgresql.ENUM(
        "draft", "published", "closed", name="vacancy_status", create_type=False
    )
    vacancy_visibility = postgresql.ENUM(
        "own_university",
        "cross_university",
        "public",
        name="vacancy_visibility",
        create_type=False,
    )
    application_status = postgresql.ENUM(
        "new",
        "shortlisted",
        "interview",
        "offer",
        "accepted",
        "rejected",
        "withdrawn",
        name="application_status",
        create_type=False,
    )
    bind = op.get_bind()
    vacancy_format.create(bind, checkfirst=True)
    vacancy_status.create(bind, checkfirst=True)
    vacancy_visibility.create(bind, checkfirst=True)
    application_status.create(bind, checkfirst=True)

    op.create_table(
        "vacancies",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "employer_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "university_id",
            sa.Integer(),
            sa.ForeignKey("universities.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("tasks", sa.Text(), nullable=False, server_default=""),
        sa.Column("requirements", sa.Text(), nullable=False, server_default=""),
        sa.Column("required_skills", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("paid", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("payment_terms", sa.String(255), nullable=False, server_default=""),
        sa.Column("places", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("format", vacancy_format, nullable=False, server_default="office"),
        sa.Column("period_label", sa.String(255), nullable=False, server_default=""),
        sa.Column("start_date", sa.Date(), nullable=True),
        sa.Column("end_date", sa.Date(), nullable=True),
        sa.Column("course_filter", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column(
            "visibility", vacancy_visibility, nullable=False, server_default="own_university"
        ),
        sa.Column("status", vacancy_status, nullable=False, server_default="draft"),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_vacancies_employer_id", "vacancies", ["employer_id"])
    op.create_index("ix_vacancies_university_id", "vacancies", ["university_id"])
    op.create_index("ix_vacancies_status", "vacancies", ["status"])

    op.create_table(
        "applications",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "vacancy_id",
            sa.Integer(),
            sa.ForeignKey("vacancies.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "student_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("cover_letter", sa.Text(), nullable=False, server_default=""),
        sa.Column("status", application_status, nullable=False, server_default="new"),
        sa.Column("timeline", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("vacancy_id", "student_id", name="uq_application_vacancy_student"),
    )
    op.create_index("ix_applications_vacancy_id", "applications", ["vacancy_id"])
    op.create_index("ix_applications_student_id", "applications", ["student_id"])
    op.create_index("ix_applications_status", "applications", ["status"])


def downgrade() -> None:
    op.drop_table("applications")
    op.drop_table("vacancies")
    postgresql.ENUM(name="application_status").drop(op.get_bind(), checkfirst=True)
    postgresql.ENUM(name="vacancy_visibility").drop(op.get_bind(), checkfirst=True)
    postgresql.ENUM(name="vacancy_status").drop(op.get_bind(), checkfirst=True)
    postgresql.ENUM(name="vacancy_format").drop(op.get_bind(), checkfirst=True)
