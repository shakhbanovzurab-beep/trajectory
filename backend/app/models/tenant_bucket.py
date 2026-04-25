"""Изолированный S3-бакет на каждого пользователя (студент или работодатель).

Provider — `timeweb` или `local` (для dev/MinIO). Credentials шифруются Fernet
ключом из env (`S3_ENCRYPTION_KEY`) — см. `services/encryption.py`.
"""

from sqlalchemy import ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class TenantBucket(TimestampMixin, Base):
    __tablename__ = "tenant_buckets"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), unique=True
    )
    provider: Mapped[str] = mapped_column(String(32), default="timeweb")
    bucket_name: Mapped[str] = mapped_column(String(128), unique=True, index=True)
    bucket_external_id: Mapped[str] = mapped_column(String(64), default="")
    endpoint_url: Mapped[str] = mapped_column(String(255), default="")
    region: Mapped[str] = mapped_column(String(32), default="ru-1")
    access_key_encrypted: Mapped[str] = mapped_column(String(512), default="")
    secret_key_encrypted: Mapped[str] = mapped_column(String(512), default="")
