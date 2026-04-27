"""Add auth_refresh_tokens for the JWT refresh flow.

Revision ID: e4a7b9c2d8f3
Revises: c9e1f3a5d7b4

Mirrors the idempotent DDL in app/db_init.py::_ensure_auth_refresh_tokens_table.
Once CI runs `alembic upgrade head` on a pristine DB, `db_init.py` is no
longer needed for fresh installs (it stays in place as a safety net
while the transition settles).
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e4a7b9c2d8f3"
down_revision: Union[str, Sequence[str], None] = "c9e1f3a5d7b4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "auth_refresh_tokens",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("user_id", sa.String(), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("user_agent", sa.String(255), nullable=True),
        sa.Column("ip_address", sa.String(45), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("token_hash", name="uq_auth_refresh_token_hash"),
    )
    op.create_index(
        "ix_auth_refresh_user",
        "auth_refresh_tokens",
        ["user_id"],
    )
    op.create_index(
        "ix_auth_refresh_expires",
        "auth_refresh_tokens",
        ["expires_at"],
    )
    op.create_index(
        "ix_auth_refresh_user_active",
        "auth_refresh_tokens",
        ["user_id", "revoked_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_auth_refresh_user_active", table_name="auth_refresh_tokens")
    op.drop_index("ix_auth_refresh_expires", table_name="auth_refresh_tokens")
    op.drop_index("ix_auth_refresh_user", table_name="auth_refresh_tokens")
    op.drop_table("auth_refresh_tokens")
