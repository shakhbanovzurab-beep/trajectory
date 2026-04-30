"""construction vacancies + outcome capture

Revision ID: h2v3a4c5n6y7
Revises: g1c2s3t4r5n6
Create Date: 2026-04-28
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "h2v3a4c5n6y7"
down_revision: Union[str, None] = "g1c2s3t4r5n6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


_VACANCY_COLS: tuple[tuple[str, str], ...] = (
    ("position_type", "VARCHAR(30)"),
    ("target_courses", "JSON"),
    ("documentation_section", "JSON"),
    ("object_types", "JSON"),
    ("work_format", "JSON"),
    ("duration_weeks", "SMALLINT"),
    ("hours_per_week", "SMALLINT"),
    ("start_date", "DATE"),
    ("end_date", "DATE"),
    ("required_tools", "JSON"),
    ("required_normatives", "JSON"),
    ("required_ai", "JSON"),
    ("required_soft_skills", "JSON"),
    ("selection_stages", "JSON"),
    ("compensation", "JSON"),
)


def _add_vacancy_cols() -> None:
    for name, type_ in _VACANCY_COLS:
        op.execute(f"ALTER TABLE vacancies ADD COLUMN IF NOT EXISTS {name} {type_}")


def _create_outcome_table() -> None:
    op.create_table(
        "vacancy_outcome",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "user_id", sa.String(),
            sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column(
            "vacancy_id", sa.String(),
            sa.ForeignKey("vacancies.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("event", sa.String(length=40), nullable=False),
        sa.Column("actor", sa.String(length=20), nullable=False, server_default="system"),
        sa.Column("meta", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False, server_default=sa.func.now()),
    )
    op.create_index(
        "ix_vacancy_outcome_user_vacancy", "vacancy_outcome", ["user_id", "vacancy_id"],
    )
    op.create_index(
        "ix_vacancy_outcome_vacancy_event", "vacancy_outcome", ["vacancy_id", "event"],
    )
    op.create_index("ix_vacancy_outcome_created", "vacancy_outcome", ["created_at"])


def upgrade() -> None:
    _add_vacancy_cols()
    _create_outcome_table()


def downgrade() -> None:
    op.drop_index("ix_vacancy_outcome_created", table_name="vacancy_outcome")
    op.drop_index("ix_vacancy_outcome_vacancy_event", table_name="vacancy_outcome")
    op.drop_index("ix_vacancy_outcome_user_vacancy", table_name="vacancy_outcome")
    op.drop_table("vacancy_outcome")
    for name, _t in _VACANCY_COLS:
        op.execute(f"ALTER TABLE vacancies DROP COLUMN IF EXISTS {name}")
