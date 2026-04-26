"""Тред 1-to-1 переписки между двумя пользователями.

Канонизация пары (user_a_id, user_b_id) гарантирует уникальность:
user_a_id всегда меньше user_b_id. Тред можно опционально привязать к
application_id, чтобы переписка по конкретной вакансии группировалась.
"""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class DirectThread(TimestampMixin, Base):
    __tablename__ = "direct_threads"
    __table_args__ = (
        UniqueConstraint("user_a_id", "user_b_id", name="uq_thread_pair"),
        CheckConstraint("user_a_id < user_b_id", name="ck_thread_pair_ordered"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_a_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    user_b_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    application_id: Mapped[int | None] = mapped_column(
        ForeignKey("applications.id", ondelete="SET NULL"), nullable=True, index=True
    )
    last_message_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, index=True
    )
