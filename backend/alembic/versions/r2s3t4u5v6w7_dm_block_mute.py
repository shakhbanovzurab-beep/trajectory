"""Direct-message blocks and per-conversation mutes."""

from __future__ import annotations

from alembic import op


revision = "r2s3t4u5v6w7"
down_revision = "q1r2s3t4u5v6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS user_blocks (
            id          SERIAL PRIMARY KEY,
            blocker_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            blocked_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT uq_user_block_pair UNIQUE (blocker_id, blocked_id)
        )
    """)
    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_user_blocks_blocker
            ON user_blocks (blocker_id)
    """)
    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_user_blocks_blocked
            ON user_blocks (blocked_id)
    """)
    op.execute("""
        CREATE TABLE IF NOT EXISTS direct_conversation_mutes (
            id             SERIAL PRIMARY KEY,
            user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            other_user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
            CONSTRAINT uq_dm_mute_pair UNIQUE (user_id, other_user_id)
        )
    """)
    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_dm_mutes_user
            ON direct_conversation_mutes (user_id)
    """)


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS direct_conversation_mutes")
    op.execute("DROP TABLE IF EXISTS user_blocks")
