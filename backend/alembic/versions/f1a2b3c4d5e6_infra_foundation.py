"""Integrations infra foundation: webhooks, DLQ, KEK audit, encrypted TW creds.

Revision ID: f1a2b3c4d5e6
Revises: f8a1b2c3d4e5

Adds infrastructure tables used by the new integrations layer (Phase 1):
- outbound_webhooks + webhook_deliveries: replace inline calendar_webhooks
- dead_letters: queue-agnostic retry-exhausted parking lot
- kek_versions: audit trail for KEK rotation

Extends company_profiles with encrypted Timeweb S3 credential columns
(tw_access_key_enc, tw_secret_key_enc). Plaintext columns are kept so the
existing read-path keeps working; dual-write begins in the next release,
dual-read after that, plaintext drop in the third release.
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "f1a2b3c4d5e6"
down_revision: Union[str, Sequence[str], None] = "f8a1b2c3d4e5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    _create_outbound_webhooks()
    _create_webhook_deliveries()
    _create_dead_letters()
    _create_kek_versions()
    _add_encrypted_company_profile_columns()


def downgrade() -> None:
    op.drop_column("company_profiles", "tw_secret_key_enc")
    op.drop_column("company_profiles", "tw_access_key_enc")
    op.drop_table("kek_versions")
    op.drop_table("dead_letters")
    op.drop_index("ix_webhook_deliveries_due", table_name="webhook_deliveries")
    op.drop_index("ix_webhook_deliveries_webhook", table_name="webhook_deliveries")
    op.drop_table("webhook_deliveries")
    op.drop_index("ix_outbound_webhooks_owner", table_name="outbound_webhooks")
    op.drop_table("outbound_webhooks")


def _create_outbound_webhooks() -> None:
    op.create_table(
        "outbound_webhooks",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=False), primary_key=True),
        sa.Column("owner_id", sa.String(), nullable=False),
        sa.Column("url", sa.Text(), nullable=False),
        sa.Column("secret_enc", sa.LargeBinary(), nullable=False),
        sa.Column("events", sa.dialects.postgresql.JSONB(), nullable=False),
        sa.Column("headers", sa.dialects.postgresql.JSONB(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], ondelete="CASCADE"),
    )
    op.create_index("ix_outbound_webhooks_owner", "outbound_webhooks", ["owner_id"])


def _create_webhook_deliveries() -> None:
    op.create_table(
        "webhook_deliveries",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=False), primary_key=True),
        sa.Column("webhook_id", sa.dialects.postgresql.UUID(as_uuid=False), nullable=False),
        sa.Column("event_id", sa.dialects.postgresql.UUID(as_uuid=False), nullable=True),
        sa.Column("event_type", sa.String(64), nullable=False),
        sa.Column("payload", sa.dialects.postgresql.JSONB(), nullable=False),
        sa.Column("status", sa.String(16), nullable=False, server_default=sa.text("'pending'")),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("next_attempt_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("response_status", sa.Integer(), nullable=True),
        sa.Column("response_body_hash", sa.String(64), nullable=True),
        sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["webhook_id"], ["outbound_webhooks.id"], ondelete="CASCADE"),
    )
    op.create_index("ix_webhook_deliveries_webhook", "webhook_deliveries", ["webhook_id"])
    op.create_index(
        "ix_webhook_deliveries_due",
        "webhook_deliveries",
        ["status", "next_attempt_at"],
    )


def _create_dead_letters() -> None:
    op.create_table(
        "dead_letters",
        sa.Column("id", sa.dialects.postgresql.UUID(as_uuid=False), primary_key=True),
        sa.Column("source", sa.String(32), nullable=False),
        sa.Column("job_name", sa.String(128), nullable=False),
        sa.Column("job_args", sa.JSON(), nullable=False),
        sa.Column("error_class", sa.String(128), nullable=True),
        sa.Column("error_text", sa.Text(), nullable=True),
        sa.Column("stack_hash", sa.String(64), nullable=True),
        sa.Column("failed_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("replayed_at", sa.DateTime(timezone=True), nullable=True),
    )


def _create_kek_versions() -> None:
    op.create_table(
        "kek_versions",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("version", sa.Integer(), nullable=False, unique=True),
        sa.Column("kid", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("retired_at", sa.DateTime(timezone=True), nullable=True),
    )


def _add_encrypted_company_profile_columns() -> None:
    op.add_column(
        "company_profiles",
        sa.Column("tw_access_key_enc", sa.LargeBinary(), nullable=True),
    )
    op.add_column(
        "company_profiles",
        sa.Column("tw_secret_key_enc", sa.LargeBinary(), nullable=True),
    )
