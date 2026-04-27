"""Universal OAuth accounts storage.

Revision ID: f2b3c4d5e6f7
Revises: f1a2b3c4d5e6

Adds ``oauth_accounts`` — the single table for all external OAuth grants
(Google, Microsoft, Yandex, CalDAV app-passwords, future providers). Tokens
are stored encrypted; raw values never hit the DB.

Multi-account per (user, provider) is supported via UNIQUE
(user_id, provider, external_account_id). The cron refresh poller hits
``(status, expires_at)`` — hence the compound index.
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "f2b3c4d5e6f7"
down_revision: Union[str, Sequence[str], None] = "f1a2b3c4d5e6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "oauth_accounts",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=False), primary_key=True),
        sa.Column("user_id", sa.String(), nullable=False),
        sa.Column("provider", sa.String(30), nullable=False),
        sa.Column("external_account_id", sa.String(255), nullable=False),
        sa.Column("display_name", sa.String(255), nullable=True),
        sa.Column("access_token_enc", sa.LargeBinary(), nullable=True),
        sa.Column("refresh_token_enc", sa.LargeBinary(), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "scopes",
            sa.dialects.postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column("status", sa.String(20), nullable=False, server_default=sa.text("'active'")),
        sa.Column("last_refreshed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.String(500), nullable=True),
        sa.Column(
            "consecutive_refresh_failures",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column("provider_metadata", sa.dialects.postgresql.JSONB(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.UniqueConstraint(
            "user_id",
            "provider",
            "external_account_id",
            name="uq_oauth_account_user_provider_external",
        ),
    )
    op.create_index("ix_oauth_accounts_user", "oauth_accounts", ["user_id"])
    op.create_index(
        "ix_oauth_accounts_refresh_due",
        "oauth_accounts",
        ["status", "expires_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_oauth_accounts_refresh_due", table_name="oauth_accounts")
    op.drop_index("ix_oauth_accounts_user", table_name="oauth_accounts")
    op.drop_table("oauth_accounts")
