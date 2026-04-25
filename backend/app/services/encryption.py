"""Симметричное шифрование чувствительных строк через Fernet (AES-128-CBC + HMAC).

Ключ берётся из переменной окружения `S3_ENCRYPTION_KEY` (Fernet key, 32 байта
base64). Для dev можно сгенерировать через
`python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`.

При отсутствии ключа — fail fast в production, в development допускается
fallback на детерминированный ключ из jwt_secret_key (НЕ для prod).
"""

import base64
import hashlib
from functools import lru_cache

from cryptography.fernet import Fernet, InvalidToken

from app.config import get_settings


@lru_cache(maxsize=1)
def _cipher() -> Fernet:
    settings = get_settings()
    raw = settings.s3_encryption_key
    if not raw:
        if settings.env == "production":
            raise RuntimeError("S3_ENCRYPTION_KEY обязателен в production")
        # dev fallback: детерминированный ключ из jwt_secret_key
        digest = hashlib.sha256(settings.jwt_secret_key.encode("utf-8")).digest()
        raw = base64.urlsafe_b64encode(digest).decode("ascii")
    return Fernet(raw.encode("ascii"))


def encrypt(plaintext: str) -> str:
    if not plaintext:
        return ""
    return _cipher().encrypt(plaintext.encode("utf-8")).decode("ascii")


def decrypt(token: str) -> str:
    if not token:
        return ""
    try:
        return _cipher().decrypt(token.encode("ascii")).decode("utf-8")
    except InvalidToken as exc:
        raise ValueError("Невозможно расшифровать значение") from exc
