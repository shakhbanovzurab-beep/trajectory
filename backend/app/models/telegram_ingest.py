from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class TelegramIngest(Base):
    __tablename__ = "telegram_ingest"
    __table_args__ = (
        UniqueConstraint("chat_id", "message_id", name="uq_telegram_ingest_chat_message"),
        Index("ix_telegram_ingest_vacancy", "vacancy_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    chat_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    message_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    vacancy_id: Mapped[str | None] = mapped_column(
        String, ForeignKey("vacancies.id", ondelete="SET NULL"), nullable=True
    )
    raw_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    forward_from: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, default=datetime.utcnow)
