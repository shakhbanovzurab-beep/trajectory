"""recommendation_feedback — explicit like/dislike on recommended vacancies

Stage-1 gap for the neural recsys: captures explicit positive/negative feedback
on recommendations as a ranking signal.
"""

from __future__ import annotations

from alembic import op


revision = "u5v6w7x8y9z0"
down_revision = "t4u5v6w7x8y9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS recommendation_feedback (
            id          BIGSERIAL PRIMARY KEY,
            user_id     VARCHAR NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            vacancy_id  VARCHAR NOT NULL REFERENCES vacancies(id) ON DELETE CASCADE,
            signal      VARCHAR(10) NOT NULL,
            source      VARCHAR(20) NOT NULL DEFAULT 'recommendations',
            created_at  TIMESTAMP DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX IF NOT EXISTS ix_recfb_user ON recommendation_feedback (user_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_recfb_vacancy ON recommendation_feedback (vacancy_id)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS recommendation_feedback")
