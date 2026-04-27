"""Create user_consents audit table.

Revision ID: e7b3c5d9f1a2
Revises: d5f9a1c2b7e8

One row per explicit acceptance event (terms, privacy, pd_consent,
marketing). Captures IP and User-Agent at the moment of acceptance so
the operator can produce evidence of consent per 152-FZ Art. 9.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e7b3c5d9f1a2"
down_revision: Union[str, Sequence[str], None] = "d5f9a1c2b7e8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "user_consents",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.String(), nullable=False),
        sa.Column("document_type", sa.String(32), nullable=False),
        sa.Column("document_version", sa.String(32), nullable=False),
        sa.Column(
            "accepted_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("ip_address", sa.String(45), nullable=True),
        sa.Column("user_agent", sa.String(512), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
    )
    op.create_index(
        "ix_user_consents_user_id", "user_consents", ["user_id"],
    )
    op.create_index(
        "ix_user_consents_user_doc",
        "user_consents",
        ["user_id", "document_type"],
    )


def downgrade() -> None:
    op.drop_index("ix_user_consents_user_doc", table_name="user_consents")
    op.drop_index("ix_user_consents_user_id", table_name="user_consents")
    op.drop_table("user_consents")
