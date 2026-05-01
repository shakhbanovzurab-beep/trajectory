"""НЭП handshake — add document hash, platform signature and signer fields

Upgrades side_job_handshakes to store the full НЭП audit record:
document_hash (SHA-256), platform_signature (HMAC-SHA256), signer name and email.
"""

from __future__ import annotations

from alembic import op


revision = "k5l6m7n8o0p1"
down_revision = "j4k5l6m7n8o9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        ALTER TABLE side_job_handshakes
            ADD COLUMN IF NOT EXISTS document_hash  VARCHAR(64),
            ADD COLUMN IF NOT EXISTS platform_signature TEXT,
            ADD COLUMN IF NOT EXISTS signer_name   VARCHAR(200),
            ADD COLUMN IF NOT EXISTS signer_email  VARCHAR(200)
    """)


def downgrade() -> None:
    op.execute("""
        ALTER TABLE side_job_handshakes
            DROP COLUMN IF EXISTS document_hash,
            DROP COLUMN IF EXISTS platform_signature,
            DROP COLUMN IF EXISTS signer_name,
            DROP COLUMN IF EXISTS signer_email
    """)
