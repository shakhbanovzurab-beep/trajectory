"""Композитные индексы под горячие выборки feed/unread/last-message.

Revision ID: 20260426_1200
Revises: 20260425_1900
Create Date: 2026-04-26 12:00:00.000000
"""

from collections.abc import Sequence

from alembic import op

revision: str = "20260426_1200"
down_revision: str | Sequence[str] | None = "20260425_1900"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index(
        "ix_vacancies_status_published_at",
        "vacancies",
        ["status", "published_at"],
        postgresql_using="btree",
    )
    op.create_index(
        "ix_channel_messages_channel_id_id",
        "channel_messages",
        ["channel_id", "id"],
    )
    op.create_index(
        "ix_direct_messages_thread_id_id",
        "direct_messages",
        ["thread_id", "id"],
    )
    op.create_index(
        "ix_direct_messages_thread_sender_unread",
        "direct_messages",
        ["thread_id", "sender_id", "is_read"],
    )
    op.create_index(
        "ix_direct_threads_user_a_last_message_at",
        "direct_threads",
        ["user_a_id", "last_message_at"],
    )
    op.create_index(
        "ix_direct_threads_user_b_last_message_at",
        "direct_threads",
        ["user_b_id", "last_message_at"],
    )
    op.create_index(
        "ix_applications_student_id_id",
        "applications",
        ["student_id", "id"],
    )
    op.create_index(
        "ix_applications_vacancy_id_id",
        "applications",
        ["vacancy_id", "id"],
    )


def downgrade() -> None:
    op.drop_index("ix_applications_vacancy_id_id", table_name="applications")
    op.drop_index("ix_applications_student_id_id", table_name="applications")
    op.drop_index(
        "ix_direct_threads_user_b_last_message_at", table_name="direct_threads"
    )
    op.drop_index(
        "ix_direct_threads_user_a_last_message_at", table_name="direct_threads"
    )
    op.drop_index(
        "ix_direct_messages_thread_sender_unread", table_name="direct_messages"
    )
    op.drop_index("ix_direct_messages_thread_id_id", table_name="direct_messages")
    op.drop_index(
        "ix_channel_messages_channel_id_id", table_name="channel_messages"
    )
    op.drop_index("ix_vacancies_status_published_at", table_name="vacancies")
