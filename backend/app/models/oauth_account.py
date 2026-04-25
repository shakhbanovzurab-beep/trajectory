"""Привязка внешнего OAuth-аккаунта к пользователю.

Тоkены провайдеров (access/refresh) не хранятся: при текущей логике они
нужны только в момент логина для разовой подгрузки профиля. Если в будущем
понадобятся отложенные вызовы внешних API, добавить отдельную таблицу с
column-level encryption (Fernet/AES-GCM с ключом из env, не из БД).
"""

from sqlalchemy import ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class OAuthAccount(TimestampMixin, Base):
    __tablename__ = "oauth_accounts"
    __table_args__ = (
        UniqueConstraint("provider", "external_id", name="uq_oauth_provider_external"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    provider: Mapped[str] = mapped_column(String(32), index=True)
    external_id: Mapped[str] = mapped_column(String(128))
    email: Mapped[str] = mapped_column(String(255), default="")
    display_name: Mapped[str] = mapped_column(String(255), default="")
    avatar_url: Mapped[str] = mapped_column(String(512), default="")
