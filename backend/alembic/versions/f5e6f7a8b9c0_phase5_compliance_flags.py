"""Phase 5 — feature flags + integration audit log.

Revision ID: f5e6f7a8b9c0
Revises: f4d5e6f7a8b9

Two new tables:
- feature_flags: key-addressed flag records with percent rollout + overrides.
- integration_audit_log: append-only event stream for OAuth/sync/webhooks/DSR.
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "f5e6f7a8b9c0"
down_revision: Union[str, Sequence[str], None] = "f4d5e6f7a8b9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    _create_feature_flags()
    _create_integration_audit_log()


def downgrade() -> None:
    op.drop_index(
        "ix_integration_audit_log_action", table_name="integration_audit_log",
    )
    op.drop_index(
        "ix_integration_audit_log_company", table_name="integration_audit_log",
    )
    op.drop_index(
        "ix_integration_audit_log_user", table_name="integration_audit_log",
    )
    op.drop_table("integration_audit_log")
    op.drop_table("feature_flags")


def _create_feature_flags() -> None:
    op.create_table(
        "feature_flags",
        sa.Column("key", sa.String(100), primary_key=True),
        sa.Column("description", sa.String(500), nullable=True),
        sa.Column(
            "enabled_percent",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column(
            "enabled_for_users",
            sa.dialects.postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column(
            "company_override",
            sa.dialects.postgresql.JSONB(),
            nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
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
    )


def _create_integration_audit_log() -> None:
    op.create_table(
        "integration_audit_log",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=False), primary_key=True),
        sa.Column("user_id", sa.String(), nullable=True),
        sa.Column("company_id", sa.Integer(), nullable=True),
        sa.Column("provider", sa.String(30), nullable=True),
        sa.Column("action", sa.String(64), nullable=False),
        sa.Column("payload_hash", sa.String(64), nullable=True),
        sa.Column("ip", sa.dialects.postgresql.INET(), nullable=True),
        sa.Column("user_agent", sa.String(500), nullable=True),
        sa.Column("trace_id", sa.String(32), nullable=True),
        sa.Column("error_text", sa.Text(), nullable=True),
        sa.Column(
            "occurred_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    op.create_index(
        "ix_integration_audit_log_user", "integration_audit_log", ["user_id"],
    )
    op.create_index(
        "ix_integration_audit_log_company", "integration_audit_log", ["company_id"],
    )
    op.create_index(
        "ix_integration_audit_log_action", "integration_audit_log", ["action"],
    )
