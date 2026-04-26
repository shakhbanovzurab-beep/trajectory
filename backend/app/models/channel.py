"""Канал коммьюнити (групповой публичный чат).

Multi-tenant: канал привязан к университету; видим только участникам
этого вуза. `admin_only` — пишут только админы/superadmin (фактически
read-only канал-объявления). Сообщения/реакции/прочитанность — отдельные
таблицы (см. соседние файлы).
"""

from sqlalchemy import Boolean, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class Channel(TimestampMixin, Base):
    __tablename__ = "channels"

    id: Mapped[int] = mapped_column(primary_key=True)
    university_id: Mapped[int | None] = mapped_column(
        ForeignKey("universities.id", ondelete="CASCADE"), nullable=True, index=True
    )
    slug: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(128))
    description: Mapped[str] = mapped_column(Text, default="")
    admin_only: Mapped[bool] = mapped_column(Boolean, default=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, index=True)
    icon: Mapped[str] = mapped_column(String(32), default="hash")
