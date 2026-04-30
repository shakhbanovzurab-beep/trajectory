"""Phase 2 M05 — side_jobs domain

Tables: side_jobs, side_job_invitations, side_job_handshakes,
        side_job_cards, side_job_card_files, side_job_card_comments,
        side_job_card_log, side_job_ratings
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "i3j4k5l6m7n8"
down_revision = "h2v3a4c5n6y7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    _create_side_jobs()
    _create_invitations()
    _create_handshakes()
    _create_cards()
    _create_card_files()
    _create_card_comments()
    _create_card_log()
    _create_ratings()


def _create_side_jobs() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS side_jobs (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            employer_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            title VARCHAR(200) NOT NULL,
            description TEXT NOT NULL,
            addressing_mode VARCHAR(20) NOT NULL DEFAULT 'named',
            documentation_section VARCHAR(20),
            tool_requirements JSONB NOT NULL DEFAULT '[]',
            deadline TIMESTAMPTZ,
            compensation JSONB NOT NULL DEFAULT '{}',
            status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
            assigned_student_id VARCHAR REFERENCES users(id) ON DELETE SET NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX IF NOT EXISTS ix_side_jobs_employer ON side_jobs(employer_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_side_jobs_student ON side_jobs(assigned_student_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_side_jobs_status ON side_jobs(status)")


def _create_invitations() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS side_job_invitations (
            id SERIAL PRIMARY KEY,
            side_job_id UUID NOT NULL REFERENCES side_jobs(id) ON DELETE CASCADE,
            student_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            status VARCHAR(20) NOT NULL DEFAULT 'pending',
            invited_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            responded_at TIMESTAMPTZ,
            expires_at TIMESTAMPTZ
        )
    """)
    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_side_job_invitations_job
        ON side_job_invitations(side_job_id)
    """)
    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_side_job_invitations_student
        ON side_job_invitations(student_id)
    """)


def _create_handshakes() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS side_job_handshakes (
            id SERIAL PRIMARY KEY,
            side_job_id UUID NOT NULL REFERENCES side_jobs(id) ON DELETE CASCADE,
            party VARCHAR(20) NOT NULL,
            accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            ip INET,
            terms_version VARCHAR(32) NOT NULL DEFAULT '1.0',
            terms_hash VARCHAR(64) NOT NULL DEFAULT '',
            UNIQUE(side_job_id, party)
        )
    """)
    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_side_job_handshakes_job
        ON side_job_handshakes(side_job_id)
    """)


def _create_cards() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS side_job_cards (
            id SERIAL PRIMARY KEY,
            side_job_id UUID NOT NULL REFERENCES side_jobs(id) ON DELETE CASCADE,
            column_name VARCHAR(20) NOT NULL DEFAULT 'todo',
            position INT NOT NULL DEFAULT 1024,
            title VARCHAR(200) NOT NULL,
            description TEXT,
            checklist JSONB NOT NULL DEFAULT '[]',
            deadline TIMESTAMPTZ,
            time_estimate_minutes INT,
            time_spent_minutes INT NOT NULL DEFAULT 0,
            documentation_section VARCHAR(20),
            created_by VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
    """)
    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_side_job_cards_job
        ON side_job_cards(side_job_id, column_name, position)
    """)


def _create_card_files() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS side_job_card_files (
            id SERIAL PRIMARY KEY,
            card_id INT NOT NULL REFERENCES side_job_cards(id) ON DELETE CASCADE,
            version INT NOT NULL DEFAULT 1,
            url TEXT NOT NULL,
            name VARCHAR(255) NOT NULL,
            uploaded_by VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
    """)
    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_side_job_card_files_card
        ON side_job_card_files(card_id)
    """)


def _create_card_comments() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS side_job_card_comments (
            id SERIAL PRIMARY KEY,
            card_id INT NOT NULL REFERENCES side_job_cards(id) ON DELETE CASCADE,
            author_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            text TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
    """)
    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_side_job_card_comments_card
        ON side_job_card_comments(card_id)
    """)


def _create_card_log() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS side_job_card_log (
            id SERIAL PRIMARY KEY,
            card_id INT NOT NULL REFERENCES side_job_cards(id) ON DELETE CASCADE,
            actor_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            action VARCHAR(50) NOT NULL,
            meta JSONB NOT NULL DEFAULT '{}',
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
    """)
    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_side_job_card_log_card
        ON side_job_card_log(card_id, created_at)
    """)


def _create_ratings() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS side_job_ratings (
            id SERIAL PRIMARY KEY,
            side_job_id UUID NOT NULL REFERENCES side_jobs(id) ON DELETE CASCADE,
            rater_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            ratee_id VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            score SMALLINT NOT NULL CHECK (score BETWEEN 1 AND 5),
            comment TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            UNIQUE(side_job_id, rater_id)
        )
    """)
    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_side_job_ratings_job
        ON side_job_ratings(side_job_id)
    """)
    op.execute("""
        CREATE INDEX IF NOT EXISTS ix_side_job_ratings_ratee
        ON side_job_ratings(ratee_id)
    """)


def downgrade() -> None:
    for tbl in (
        "side_job_ratings", "side_job_card_log", "side_job_card_comments",
        "side_job_card_files", "side_job_cards", "side_job_handshakes",
        "side_job_invitations", "side_jobs",
    ):
        op.execute(f"DROP TABLE IF EXISTS {tbl} CASCADE")
