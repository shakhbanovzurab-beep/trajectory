"""Yandex Cloud IAM provisioning: per-tenant service accounts + static keys.

Mirrors the Timeweb flow ([app.services.timeweb_service]) but creates a Yandex
service account (SA) with a static access key scoped to a prefix inside one of
the shared buckets. The SA's IAM token comes from the master SA's authorized
key — kept encrypted in ``cloud_provider_config.yc_master_sa_key_enc``.

Flow for ``provision_tenant_iam``:
    1. Get IAM token for master SA via JWT assertion.
    2. Create SA ``trajectory-{kind}-{tenant[:8]}`` in the configured folder.
    3. Bind ``storage.editor`` on the folder (prefix isolation lives in code).
    4. Create static access key (S3 compatible) — return key id + secret.

All API calls are best-effort with retries left to the caller; failures bubble
up so the caller can decide whether to fall back to the master SA.
"""

from __future__ import annotations

import json
import logging
import time
from typing import Any

import httpx

from app.services.crypto_service import decrypt_str

logger = logging.getLogger(__name__)

DEFAULT_IAM_ENDPOINT = "https://iam.api.cloud.yandex.net"
RM_ENDPOINT = "https://resource-manager.api.cloud.yandex.net"
JWT_LIFETIME_SECONDS = 360


class YandexCloudError(Exception):
    """Raised on Yandex Cloud API failures (HTTP non-2xx or malformed payload)."""


def _build_jwt(sa_key: dict[str, Any]) -> str:
    """Build a JWT assertion for ``POST /iam/v1/tokens``.

    sa_key shape (Yandex authorized key JSON):
        {"id": "...", "service_account_id": "...", "private_key": "-----BEGIN..."}
    """
    import jwt  # PyJWT

    now = int(time.time())
    payload = {
        "aud": "https://iam.api.cloud.yandex.net/iam/v1/tokens",
        "iss": sa_key["service_account_id"],
        "iat": now,
        "exp": now + JWT_LIFETIME_SECONDS,
    }
    return jwt.encode(
        payload,
        sa_key["private_key"],
        algorithm="PS256",
        headers={"kid": sa_key["id"]},
    )


def _fetch_iam_token(sa_key_blob: bytes) -> str:
    """Exchange the master SA's authorized key for a short-lived IAM token."""
    raw = decrypt_str(sa_key_blob)
    sa_key = json.loads(raw)
    assertion = _build_jwt(sa_key)
    with httpx.Client(timeout=15) as client:
        resp = client.post(
            f"{DEFAULT_IAM_ENDPOINT}/iam/v1/tokens",
            json={"jwt": assertion},
        )
    if resp.status_code != 200:
        raise YandexCloudError(f"IAM token failed: {resp.status_code} {resp.text}")
    return resp.json()["iamToken"]


def _auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _create_service_account(token: str, folder_id: str, name: str) -> str:
    body = {"folderId": folder_id, "name": name, "description": "trajectory tenant SA"}
    with httpx.Client(timeout=30) as client:
        resp = client.post(
            f"{DEFAULT_IAM_ENDPOINT}/iam/v1/serviceAccounts",
            headers=_auth_headers(token),
            json=body,
        )
    if resp.status_code not in (200, 201):
        raise YandexCloudError(f"Create SA failed: {resp.status_code} {resp.text}")
    op = resp.json()
    # Yandex returns a long-running op; metadata.serviceAccountId is what we need
    return op.get("metadata", {}).get("serviceAccountId") or op.get("response", {}).get("id", "")


def _bind_storage_editor(token: str, folder_id: str, sa_id: str) -> None:
    body = {
        "accessBindingDeltas": [
            {
                "action": "ADD",
                "accessBinding": {
                    "roleId": "storage.editor",
                    "subject": {"id": sa_id, "type": "serviceAccount"},
                },
            }
        ]
    }
    with httpx.Client(timeout=30) as client:
        resp = client.post(
            f"{RM_ENDPOINT}/resource-manager/v1/folders/{folder_id}:updateAccessBindings",
            headers=_auth_headers(token),
            json=body,
        )
    if resp.status_code not in (200, 201):
        raise YandexCloudError(f"Bind role failed: {resp.status_code} {resp.text}")


def _create_access_key(token: str, sa_id: str) -> tuple[str, str]:
    body = {"serviceAccountId": sa_id, "description": "trajectory tenant static key"}
    with httpx.Client(timeout=30) as client:
        resp = client.post(
            f"{DEFAULT_IAM_ENDPOINT}/iam/aws-compatibility/v1/accessKeys",
            headers=_auth_headers(token),
            json=body,
        )
    if resp.status_code not in (200, 201):
        raise YandexCloudError(f"Access key failed: {resp.status_code} {resp.text}")
    data = resp.json()
    return data["accessKey"]["keyId"], data["secret"]


def _delete_service_account(token: str, sa_id: str) -> None:
    with httpx.Client(timeout=30) as client:
        resp = client.delete(
            f"{DEFAULT_IAM_ENDPOINT}/iam/v1/serviceAccounts/{sa_id}",
            headers=_auth_headers(token),
        )
    if resp.status_code not in (200, 204, 404):
        logger.warning("Yandex SA delete returned %s: %s", resp.status_code, resp.text)


def provision_tenant_iam(
    *,
    tenant_kind: str,
    tenant_id: str,
    folder_id: str,
    master_sa_key_enc: bytes,
    bucket: str,
    public_url: str = "",
) -> dict:
    """Provision a Yandex SA + static key for a tenant.

    Returns a dict shaped like the Timeweb credentials payload so the existing
    User / CompanyProfile columns can be reused without schema changes.
    """
    name = f"trajectory-{tenant_kind}-{tenant_id[:8]}".lower()
    token = _fetch_iam_token(master_sa_key_enc)
    sa_id = _create_service_account(token, folder_id, name)
    _bind_storage_editor(token, folder_id, sa_id)
    key_id, secret = _create_access_key(token, sa_id)
    logger.info("Yandex tenant SA provisioned: %s (sa_id=%s)", name, sa_id)
    return {
        "company_slug": name,
        "tw_bucket_id": sa_id,           # SA id stored in the bucket_id column
        "tw_bucket_name": bucket,        # shared bucket name
        "tw_access_key": key_id,
        "tw_secret_key": secret,
        "tw_subdomain": "",
        "tw_endpoint": "https://storage.yandexcloud.net",
        "public_url": public_url,
    }


def deprovision_tenant_iam(*, sa_id: str, master_sa_key_enc: bytes) -> None:
    """Remove the SA (its access keys are cascaded). Best-effort."""
    if not sa_id or not master_sa_key_enc:
        return
    try:
        token = _fetch_iam_token(master_sa_key_enc)
        _delete_service_account(token, sa_id)
    except YandexCloudError as exc:
        logger.warning("Yandex tenant deprovision failed: %s", exc)


def test_object_storage(*, endpoint: str, region: str, access_key: str,
                        secret_key: str, bucket: str) -> None:
    """Smoke-test S3 credentials with ``head_bucket``. Raises on failure."""
    import boto3
    from botocore.exceptions import ClientError

    client = boto3.client(
        "s3",
        endpoint_url=endpoint or "https://storage.yandexcloud.net",
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        region_name=region or "ru-central1",
    )
    try:
        client.head_bucket(Bucket=bucket)
    except ClientError as exc:
        raise YandexCloudError(f"head_bucket failed: {exc}") from exc
