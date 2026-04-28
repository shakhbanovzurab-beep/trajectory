"""Timeweb Cloud API integration: per-company S3 bucket provisioning."""
import logging
import re
import time

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

BASE_URL = "https://api.timeweb.cloud"
ROOT_DOMAIN = "trajectory.tech"
S3_CNAME_TARGET = "s3.twcstorage.ru"

# S3 Hot v2 10 GB preset (id=2669, ru-1, 79₽/mo, auto-upgradable up to 250 GB)
_PRESET_ID_10GB = 2669

# Russian → Latin transliteration table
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
    """Convert Cyrillic text to Latin characters."""
    result = []
    for ch in text.lower().replace("кс", "x"):
        result.append(_RU_TABLE.get(ch, ch))
    return "".join(result)


def slugify(name: str) -> str:
    """Convert company name to a valid S3 bucket slug (3–63 chars, lowercase, hyphens)."""
    transliterated = _transliterate(name)
    slug = re.sub(r"[^a-z0-9]+", "-", transliterated)
    slug = slug.strip("-")[:63]
    if len(slug) < 3:
        slug = (slug + "company")[:63]
    return slug


def _auth_headers() -> dict[str, str]:
    return {"Authorization": f"Bearer {settings.timeweb_api_token}"}


def _client() -> httpx.Client:
    return httpx.Client(base_url=BASE_URL, headers=_auth_headers(), timeout=30)


# ── API call helpers ───────────────────────────────────────────────────────


def _create_bucket(client: httpx.Client, slug: str) -> dict:
    """Create S3 bucket via Timeweb API. Returns bucket data dict."""
    body = {
        "name": slug,
        "type": "public",
        "preset_id": _PRESET_ID_10GB,
    }
    resp = client.post("/api/v1/storages/buckets", json=body)
    resp.raise_for_status()
    return resp.json().get("bucket", resp.json())


def _create_subdomain(client: httpx.Client, slug: str) -> None:
    """Create subdomain {slug}.trajectory.tech — errors are non-fatal."""
    try:
        # API appends ROOT_DOMAIN automatically; pass only the subdomain part
        resp = client.post(f"/api/v1/domains/{ROOT_DOMAIN}/subdomains/{slug}")
        if resp.status_code not in (200, 201, 204, 409):
            logger.warning("Subdomain create returned %s: %s", resp.status_code, resp.text)
    except httpx.HTTPError as exc:
        logger.warning("Subdomain create failed: %s", exc)


def _create_cname_record(client: httpx.Client, slug: str) -> None:
    """Add CNAME DNS record for {slug}.trajectory.tech — errors are non-fatal."""
    body = {"type": "CNAME", "subdomain": slug, "value": S3_CNAME_TARGET, "ttl": 300}
    try:
        resp = client.post(f"/api/v1/domains/{ROOT_DOMAIN}/dns-records", json=body)
        # 409 means record already exists — acceptable
        if resp.status_code not in (200, 201, 204, 409):
            logger.warning("CNAME record create returned %s: %s", resp.status_code, resp.text)
    except httpx.HTTPError as exc:
        logger.warning("CNAME record create failed: %s", exc)


def _bind_subdomain_to_bucket(client: httpx.Client, bucket_id: str, slug: str) -> None:
    """Bind custom subdomain to S3 bucket — retries up to 3 times, non-fatal."""
    subdomain_fqdn = f"{slug}.{ROOT_DOMAIN}"
    body = {"subdomains": [subdomain_fqdn]}
    for attempt in range(1, 4):
        try:
            resp = client.post(f"/api/v1/storages/buckets/{bucket_id}/subdomains", json=body)
            if resp.status_code not in (200, 201, 204):
                logger.warning("Subdomain bind attempt %d returned %s", attempt, resp.status_code)
            else:
                failed = [
                    e.get("subdomain") for e in resp.json().get("subdomains", [])
                    if e.get("status") == "failed"
                ]
                if not failed:
                    logger.info("Subdomain bind succeeded for %s (attempt %d)", subdomain_fqdn, attempt)
                    return
                logger.warning("Subdomain bind failed for %s (attempt %d)", failed, attempt)
        except httpx.HTTPError as exc:
            logger.warning("Subdomain bind error attempt %d: %s", attempt, exc)
        if attempt < 3:
            time.sleep(10)


def _generate_ssl(client: httpx.Client, slug: str) -> None:
    """Request SSL certificate for subdomain — errors are non-fatal."""
    subdomain_fqdn = f"{slug}.{ROOT_DOMAIN}"
    try:
        resp = client.post(
            "/api/v1/storages/certificates/generate",
            json={"subdomain": subdomain_fqdn},
        )
        if resp.status_code not in (200, 201, 204):
            logger.warning("SSL generate returned %s: %s", resp.status_code, resp.text)
    except httpx.HTTPError as exc:
        logger.warning("SSL generate failed: %s", exc)


def _extract_credentials(bucket_data: dict, slug: str) -> dict:
    """Extract S3 credentials from bucket API response."""
    bucket_id = str(bucket_data.get("id", ""))
    access_key = bucket_data.get("access_key", "")
    secret_key = bucket_data.get("secret_key", "")
    # hostname may already include scheme (e.g. "https://s3.twcstorage.ru")
    raw = bucket_data.get("hostname", "s3.twcstorage.ru")
    endpoint = raw if raw.startswith("http") else f"https://{raw}"
    subdomain = f"{slug}.{ROOT_DOMAIN}"
    return {
        "company_slug": slug,
        "tw_bucket_id": bucket_id,
        "tw_bucket_name": slug,
        "tw_access_key": access_key,
        "tw_secret_key": secret_key,
        "tw_subdomain": subdomain,
        "tw_endpoint": endpoint,
    }


# ── Public API ─────────────────────────────────────────────────────────────


def provision_bucket_and_dns(slug: str) -> dict:
    """Step 1: Create S3 bucket + DNS records. Returns credentials immediately.

    Call this first and persist credentials to DB right away so that
    deprovision can always find bucket_id even if the account is deleted
    before subdomain binding completes.
    """
    if not settings.timeweb_api_token:
        logger.warning("TIMEWEB_API_TOKEN not set; skipping S3 provisioning")
        return {}

    logger.info("Creating bucket and DNS for slug '%s'", slug)
    with _client() as client:
        bucket_data = _create_bucket(client, slug)
        bucket_id = str(bucket_data.get("id", ""))
        _create_subdomain(client, slug)
        _create_cname_record(client, slug)

    creds = _extract_credentials(bucket_data, slug)
    logger.info("Bucket and DNS ready for slug '%s' (id=%s)", slug, bucket_id)
    return creds


def provision_bind_and_ssl(bucket_id: str, slug: str) -> None:
    """Step 2: Wait for DNS propagation, then bind subdomain and issue SSL.

    Run in a background thread after Step 1 credentials are saved to DB.
    """
    logger.info("Waiting for DNS propagation for slug '%s'", slug)
    time.sleep(900)
    with _client() as client:
        _bind_subdomain_to_bucket(client, bucket_id, slug)
        _generate_ssl(client, slug)
    logger.info("Subdomain binding and SSL done for slug '%s'", slug)


# ── Deprovision helpers ────────────────────────────────────────────────────


def _delete_bucket(client: httpx.Client, bucket_id: str) -> None:
    """Delete S3 bucket — errors are non-fatal."""
    try:
        resp = client.delete(f"/api/v1/storages/buckets/{bucket_id}")
        if resp.status_code not in (200, 204, 404):
            logger.warning("Bucket delete returned %s: %s", resp.status_code, resp.text)
    except httpx.HTTPError as exc:
        logger.warning("Bucket delete failed: %s", exc)


def _delete_subdomain_binding(client: httpx.Client, bucket_id: str, slug: str) -> None:
    """Remove subdomain binding from bucket — errors are non-fatal."""
    subdomain_fqdn = f"{slug}.{ROOT_DOMAIN}"
    try:
        resp = client.request(
            "DELETE",
            f"/api/v1/storages/buckets/{bucket_id}/subdomains",
            json={"subdomains": [subdomain_fqdn]},
        )
        if resp.status_code not in (200, 204, 404):
            logger.warning("Subdomain unbind returned %s: %s", resp.status_code, resp.text)
    except httpx.HTTPError as exc:
        logger.warning("Subdomain unbind failed: %s", exc)


def _delete_dns_cname(client: httpx.Client, slug: str) -> None:
    """Find and delete the CNAME DNS record for the slug — errors are non-fatal."""
    try:
        resp = client.get(f"/api/v1/domains/{ROOT_DOMAIN}/dns-records")
        if resp.status_code != 200:
            return
        records = resp.json().get("dns_records", [])
        for rec in records:
            data = rec.get("data", {})
            if rec.get("type") == "CNAME" and data.get("subdomain") == slug:
                record_id = rec.get("id")
                client.delete(f"/api/v1/domains/{ROOT_DOMAIN}/dns-records/{record_id}")
                break
    except httpx.HTTPError as exc:
        logger.warning("DNS CNAME delete failed: %s", exc)


def _delete_subdomain(client: httpx.Client, slug: str) -> None:
    """Delete subdomain from domain zone — errors are non-fatal."""
    try:
        # API expects only the subdomain part (not full FQDN) in the path
        resp = client.delete(f"/api/v1/domains/{ROOT_DOMAIN}/subdomains/{slug}")
        if resp.status_code not in (200, 204, 404):
            logger.warning("Subdomain delete returned %s: %s", resp.status_code, resp.text)
    except httpx.HTTPError as exc:
        logger.warning("Subdomain delete failed: %s", exc)


def deprovision_company_storage(bucket_id: str, slug: str) -> None:
    """Remove S3 bucket, subdomain binding, DNS record and subdomain for a company.

    All steps are best-effort — failures are logged but do not raise.
    """
    if not settings.timeweb_api_token or not bucket_id or not slug:
        return

    logger.info("Deprovisioning storage for slug '%s' bucket '%s'", slug, bucket_id)
    with _client() as client:
        _delete_subdomain_binding(client, bucket_id, slug)
        _delete_bucket(client, bucket_id)
        _delete_dns_cname(client, slug)
        _delete_subdomain(client, slug)
    logger.info("Deprovisioning complete for slug '%s'", slug)
