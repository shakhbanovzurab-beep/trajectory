"""Internship chat — direct messages between student and company within an agreement."""

from __future__ import annotations

from alembic import op


revision = "o9p0q1r2s3t4"
down_revision = "n8o9p0q1r2s3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS internship_messages (
            id SERIAL PRIMARY KEY,
            agreement_id UUID NOT NULL
                REFERENCES internship_agreements(id) ON DELETE CASCADE,
            author_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            body TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            read_at TIMESTAMPTZ
        )
    """)
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_internship_messages_agreement "
        "ON internship_messages(agreement_id, created_at)"
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS internship_messages CASCADE")
