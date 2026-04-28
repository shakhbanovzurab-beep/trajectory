"""construction onboarding: extend users + add construction profiles

Revision ID: g1c2s3t4r5n6
Revises: f5e6f7a8b9c0
Create Date: 2026-04-28
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "g1c2s3t4r5n6"
down_revision: Union[str, None] = "f5e6f7a8b9c0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


_USER_COLS = (
    ("onboarding_domain", sa.String(length=20), {"server_default": "construction"}),
    ("university", sa.String(length=200), {}),
    ("course", sa.Integer(), {}),
    ("birth_date", sa.DateTime(), {}),
    ("phone", sa.String(length=20), {}),
    ("telegram", sa.String(length=64), {}),
    ("consent_data_processing_at", sa.DateTime(timezone=True), {}),
    ("consent_data_processing_ip", sa.String(length=45), {}),
)


def _add_user_cols() -> None:
    for name, type_, opts in _USER_COLS:
        op.execute(
            f"ALTER TABLE users ADD COLUMN IF NOT EXISTS {name} "
            f"{_render_type(type_)}{_render_default(opts)}"
        )


def _render_type(t: sa.types.TypeEngine) -> str:
    return t.compile(dialect=op.get_bind().dialect)


def _render_default(opts: dict) -> str:
    sd = opts.get("server_default")
    return f" DEFAULT '{sd}'" if sd else ""


def _create_student_profile() -> None:
    op.create_table(
        "construction_student_profile",
        sa.Column(
            "user_id", sa.String(),
            sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True,
        ),
        sa.Column("target_roles", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("documentation_sections", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("object_types", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("practice_goal", sa.String(length=40), nullable=True),
        sa.Column("continue_after_practice", sa.String(length=40), nullable=True),
        sa.Column("about_me", sa.Text(), nullable=True),
        sa.Column("tool_levels", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("specialized_skills", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("normative_docs", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("ai_tools", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("languages", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("portfolio_refs", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("soft_skills", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("work_format", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("weekly_load", sa.String(length=20), nullable=True),
        sa.Column("practice_start", sa.DateTime(), nullable=True),
        sa.Column("practice_end", sa.DateTime(), nullable=True),
        sa.Column("pay_expectation", sa.String(length=40), nullable=True),
        sa.Column("pay_min", sa.Integer(), nullable=True),
        sa.Column("travel_ready", sa.String(length=20), nullable=True),
        sa.Column("own_laptop", sa.String(length=20), nullable=True),
        sa.Column("notification_channels", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("completed_steps", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column(
            "updated_at", sa.DateTime(), nullable=False,
            server_default=sa.func.now(),
        ),
    )


def _create_employer_profile() -> None:
    op.create_table(
        "construction_employer_profile",
        sa.Column(
            "user_id", sa.String(),
            sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True,
        ),
        sa.Column("inn", sa.String(length=12), nullable=False),
        sa.Column("ogrn", sa.String(length=15), nullable=True),
        sa.Column("legal_name", sa.Text(), nullable=True),
        sa.Column("brand_name", sa.String(length=200), nullable=True),
        sa.Column("legal_address", sa.Text(), nullable=True),
        sa.Column("website", sa.String(length=200), nullable=True),
        sa.Column("logo_url", sa.Text(), nullable=True),
        sa.Column("company_size", sa.String(length=20), nullable=True),
        sa.Column("cities", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("company_type", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("hr_contact", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("decision_maker_contact", sa.JSON(), nullable=False, server_default="{}"),
        sa.Column("decision_maker_role", sa.String(length=40), nullable=True),
        sa.Column(
            "consent_university_verification", sa.Boolean(),
            nullable=False, server_default=sa.text("false"),
        ),
        sa.Column("dadata_response", sa.JSON(), nullable=True),
        sa.Column("verified_at", sa.DateTime(), nullable=True),
        sa.Column("completed_steps", sa.JSON(), nullable=False, server_default="[]"),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column(
            "updated_at", sa.DateTime(), nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index(
        "ix_construction_employer_inn", "construction_employer_profile", ["inn"],
    )


def upgrade() -> None:
    _add_user_cols()
    _create_student_profile()
    _create_employer_profile()


def downgrade() -> None:
    op.drop_index(
        "ix_construction_employer_inn", table_name="construction_employer_profile",
    )
    op.drop_table("construction_employer_profile")
    op.drop_table("construction_student_profile")
    for name, _t, _o in _USER_COLS:
        op.execute(f"ALTER TABLE users DROP COLUMN IF EXISTS {name}")
