"""telegram ingest table + vacancy moderation/expires columns

Revision ID: a3b5c7d9e1f4
Revises: f2a3b4c5d6e7
Create Date: 2026-04-17
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a3b5c7d9e1f4"
down_revision: Union[str, None] = "f2a3b4c5d6e7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "vacancies",
        sa.Column(
            "moderation_status",
            sa.String(length=16),
            nullable=False,
            server_default="approved",
        ),
    )
    op.add_column(
        "vacancies",
        sa.Column("expires_at", sa.DateTime(), nullable=True),
    )
    op.create_index(
        "ix_vacancy_moderation_expires",
        "vacancies",
        ["moderation_status", "expires_at", "archived"],
    )

    op.create_table(
        "telegram_ingest",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("chat_id", sa.BigInteger(), nullable=False),
        sa.Column("message_id", sa.BigInteger(), nullable=False),
        sa.Column(
            "vacancy_id",
            sa.String(),
            sa.ForeignKey("vacancies.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("raw_text", sa.Text(), nullable=True),
        sa.Column("forward_from", sa.String(length=200), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.UniqueConstraint(
            "chat_id", "message_id", name="uq_telegram_ingest_chat_message"
        ),
    )
    op.create_index(
        "ix_telegram_ingest_vacancy", "telegram_ingest", ["vacancy_id"]
    )


def downgrade() -> None:
    op.drop_index("ix_telegram_ingest_vacancy", table_name="telegram_ingest")
    op.drop_table("telegram_ingest")
    op.drop_index("ix_vacancy_moderation_expires", table_name="vacancies")
    op.drop_column("vacancies", "expires_at")
    op.drop_column("vacancies", "moderation_status")
