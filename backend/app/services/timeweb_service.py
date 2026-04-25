"""Timeweb Cloud — провижининг персонального S3-бакета на пользователя.

В отличие от Datrix не привязываем CNAME/SSL — только bucket. Всё остальное
(upload/list/delete/presigned URL) идёт через `s3_storage_service.py`,
который работает с любым S3-совместимым endpoint.

Стоимость: preset 2669 — 10 ГБ, 79 ₽/мес. Расширяется до 250 ГБ при росте.
В dev (без `TIMEWEB_API_TOKEN`) сервис возвращает заглушку, указывающую на
локальный MinIO с префиксом `tenant-{user_id}`.
"""

import logging
import re
from dataclasses import dataclass

import httpx

from app.config import get_settings

logger = logging.getLogger(__name__)

_RU_TABLE: dict[str, str] = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d",
    "е": "e", "ё": "yo", "ж": "zh", "з": "z", "и": "i",
    "й": "y", "к": "k", "л": "l", "м": "m", "н": "n",
    "о": "o", "п": "p", "р": "r", "с": "s", "т": "t",
    "у": "u", "ф": "f", "х": "kh", "ц": "ts", "ч": "ch",
    "ш": "sh", "щ": "shch", "ъ": "", "ы": "y", "ь": "",
    "э": "e", "ю": "yu", "я": "ya",
}


def _transliterate(text: str) -> str:
    return "".join(_RU_TABLE.get(ch, ch) for ch in text.lower())


def slugify(name: str, fallback: str = "user") -> str:
    """Чистый slug 3–55 символов: a-z 0-9 -, без двойных тире."""
    slug = re.sub(r"[^a-z0-9]+", "-", _transliterate(name)).strip("-")
    if len(slug) < 3:
        slug = (slug + fallback)[:55]
    return slug[:55]


def bucket_name_for(user_id: int, slug: str) -> str:
    """Глобально-уникальное имя бакета."""
    return f"traektoria-{slug[:40]}-{user_id}"


@dataclass(frozen=True)
class ProvisionedBucket:
    bucket_name: str
    bucket_external_id: str
    endpoint_url: str
    access_key: str
    secret_key: str


def _client() -> httpx.Client:
    settings = get_settings()
    return httpx.Client(
        base_url=settings.timeweb_base_url,
        headers={"Authorization": f"Bearer {settings.timeweb_api_token}"},
        timeout=30,
    )


def _local_stub(bucket_name: str) -> ProvisionedBucket:
    """Dev-режим: указываем на локальный MinIO с общим master-credentials."""
    settings = get_settings()
    return ProvisionedBucket(
        bucket_name=bucket_name,
        bucket_external_id="",
        endpoint_url=settings.s3_endpoint_url or "http://minio:9000",
        access_key=settings.s3_access_key,
        secret_key=settings.s3_secret_key,
    )


def provision_bucket(user_id: int, slug: str) -> ProvisionedBucket:
    """Создать персональный S3-бакет на Timeweb Cloud (preset 10 ГБ)."""
    settings = get_settings()
    bucket_name = bucket_name_for(user_id, slug)
    if not settings.timeweb_api_token:
        logger.warning("TIMEWEB_API_TOKEN пуст — fallback на локальный MinIO")
        return _local_stub(bucket_name)

    body = {
        "name": bucket_name,
        "type": "private",
        "preset_id": settings.timeweb_preset_id,
    }
    with _client() as client:
        response = client.post("/api/v1/storages/buckets", json=body)
        response.raise_for_status()
        data = response.json().get("bucket", response.json())

    raw_endpoint = data.get("hostname", "s3.twcstorage.ru")
    endpoint = raw_endpoint if raw_endpoint.startswith("http") else f"https://{raw_endpoint}"
    return ProvisionedBucket(
        bucket_name=bucket_name,
        bucket_external_id=str(data.get("id", "")),
        endpoint_url=endpoint,
        access_key=data.get("access_key", ""),
        secret_key=data.get("secret_key", ""),
    )


def deprovision_bucket(bucket_external_id: str) -> None:
    """Удалить бакет на Timeweb. Не вызывать в обычном flow — только при удалении аккаунта."""
    settings = get_settings()
    if not settings.timeweb_api_token or not bucket_external_id:
        return
    with _client() as client:
        response = client.delete(f"/api/v1/storages/buckets/{bucket_external_id}")
        if response.status_code not in (200, 204, 404):
            logger.warning(
                "Bucket delete returned %s: %s", response.status_code, response.text
            )
