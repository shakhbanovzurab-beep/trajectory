"""Add User.username + tenant_buckets table.

Revision ID: 20260425_0300
Revises: 20260424_2000
Create Date: 2026-04-25 03:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20260425_0300"
down_revision: str | Sequence[str] | None = "20260424_2000"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("username", sa.String(30), nullable=True),
    )
    op.create_unique_constraint("uq_users_username", "users", ["username"])
    op.create_index("ix_users_username", "users", ["username"])

    op.create_table(
        "tenant_buckets",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            unique=True,
            nullable=False,
        ),
        sa.Column("provider", sa.String(32), nullable=False, server_default="timeweb"),
        sa.Column("bucket_name", sa.String(128), nullable=False, unique=True),
        sa.Column("bucket_external_id", sa.String(64), nullable=False, server_default=""),
        sa.Column("endpoint_url", sa.String(255), nullable=False, server_default=""),
        sa.Column("region", sa.String(32), nullable=False, server_default="ru-1"),
        sa.Column("access_key_encrypted", sa.String(512), nullable=False, server_default=""),
        sa.Column("secret_key_encrypted", sa.String(512), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_tenant_buckets_bucket_name", "tenant_buckets", ["bucket_name"])


def downgrade() -> None:
    op.drop_table("tenant_buckets")
    op.drop_index("ix_users_username", table_name="users")
    op.drop_constraint("uq_users_username", "users", type_="unique")
    op.drop_column("users", "username")
