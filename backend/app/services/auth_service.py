import asyncio
import base64
import json
import re
import uuid
import os
import secrets as _secrets
import logging
import smtplib
import hashlib
import hmac
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

import bcrypt
import httpx
import jwt
from jwt.exceptions import PyJWTError as JWTError
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy import or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models.user import User

logger = logging.getLogger(__name__)
_EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")

SECRET_KEY = os.environ.get("JWT_SECRET_KEY", "")
if not SECRET_KEY:
    raise RuntimeError("JWT_SECRET_KEY environment variable must be set")
ALGORITHM = "HS256"
# Default 7 days keeps existing clients logged in; prod should set
# ACCESS_TOKEN_EXPIRE_MINUTES=30 once the refresh-token flow is deployed.
ACCESS_TOKEN_EXPIRE_MINUTES = int(
    os.environ.get("ACCESS_TOKEN_EXPIRE_MINUTES", str(7 * 24 * 60)),
)
REFRESH_TOKEN_EXPIRE_DAYS = int(os.environ.get("REFRESH_TOKEN_EXPIRE_DAYS", "30"))
REFRESH_TOKEN_BYTES = 48  # ~64 base64url chars

security = HTTPBearer()


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, hashed: str) -> bool:
    return bcrypt.checkpw(password.encode(), hashed.encode())


def create_access_token(user_id: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    return jwt.encode(
        {"sub": user_id, "exp": expire, "type": "access"},
        SECRET_KEY,
        algorithm=ALGORITHM,
    )


def _hash_refresh(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def issue_refresh_token(
    user_id: str,
    db: AsyncSession,
    *,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> str:
    """Persist a new refresh token for the user and return its opaque value."""
    from app.models.auth_refresh import RefreshToken

    raw = _secrets.token_urlsafe(REFRESH_TOKEN_BYTES)
    record = RefreshToken(
        id=str(uuid.uuid4()),
        user_id=user_id,
        token_hash=_hash_refresh(raw),
        expires_at=datetime.now(timezone.utc) + timedelta(days=REFRESH_TOKEN_EXPIRE_DAYS),
        user_agent=(user_agent or "")[:255] or None,
        ip_address=(ip_address or "")[:45] or None,
    )
    db.add(record)
    await db.commit()
    return raw


async def rotate_refresh_token(
    token: str,
    db: AsyncSession,
    *,
    user_agent: str | None = None,
    ip_address: str | None = None,
) -> tuple[str, str, str]:
    """Validate + revoke the incoming refresh token, issue a fresh access+refresh pair.

    The old row is revoked with a single conditional UPDATE ... RETURNING so
    two concurrent refresh calls with the same token race-safely: only one
    wins and issues the new pair; the other gets 401.

    Returns (access_token, new_refresh_token, user_id).
    """
    from sqlalchemy import update as sa_update

    from app.models.auth_refresh import RefreshToken

    now = datetime.now(timezone.utc)
    result = await db.execute(
        sa_update(RefreshToken)
        .where(
            RefreshToken.token_hash == _hash_refresh(token),
            RefreshToken.revoked_at.is_(None),
            RefreshToken.expires_at > now,
        )
        .values(revoked_at=now)
        .returning(RefreshToken.user_id)
    )
    row = result.first()
    if not row:
        raise HTTPException(status_code=401, detail="Invalid or expired refresh token")
    await db.commit()

    user_id: str = row[0]
    new_refresh = await issue_refresh_token(
        user_id, db, user_agent=user_agent, ip_address=ip_address,
    )
    return create_access_token(user_id), new_refresh, user_id


async def revoke_refresh_token(token: str, db: AsyncSession) -> None:
    """Mark a refresh token as revoked. Idempotent: unknown tokens no-op."""
    from sqlalchemy import update as sa_update

    from app.models.auth_refresh import RefreshToken

    await db.execute(
        sa_update(RefreshToken)
        .where(
            RefreshToken.token_hash == _hash_refresh(token),
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=datetime.now(timezone.utc))
    )
    await db.commit()


def decode_token(token: str) -> str | None:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        return payload.get("sub")
    except JWTError:
        return None


def generate_verification_code() -> str:
    return str(100000 + _secrets.randbelow(900000))


def is_smtp_configured() -> bool:
    return bool(settings.smtp_user and settings.smtp_password)


def create_reset_token(user_id: str) -> str:
    """Create a short-lived JWT for password reset (15 min) with unique nonce."""
    expire = datetime.now(timezone.utc) + timedelta(minutes=15)
    return jwt.encode(
        {
            "sub": user_id,
            "purpose": "password_reset",
            "exp": expire,
            "jti": uuid.uuid4().hex,
        },
        SECRET_KEY, algorithm=ALGORITHM,
    )


async def decode_reset_token(token: str) -> str | None:
    """Decode a password-reset JWT. Returns user_id or None. Single-use via Redis."""
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        if payload.get("purpose") != "password_reset":
            return None
        jti = payload.get("jti")
        if jti:
            from app.services.cache_service import cache_get, cache_set
            if await cache_get(f"used_reset:{jti}"):
                return None
            await cache_set(f"used_reset:{jti}", True, ttl=900)
        return payload.get("sub")
    except JWTError:
        return None


_LOGO_SVG_DATA = (
    '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Траектория"'
    ' viewBox="0 0 1080 220" fill="#0a0a0a">'
    '<text x="0" y="190" font-family="Inter,system-ui,-apple-system,Segoe UI,sans-serif"'
    ' font-size="170" font-weight="900" textLength="1000"'
    ' lengthAdjust="spacingAndGlyphs">Траектория</text>'
    '<polyline points="899,78 944,40 989,78" fill="none" stroke="#0a0a0a"'
    ' stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>'
    '</svg>'
)

# Gmail strips inline <svg> — use <img> with base64 data URI instead
_LOGO_IMG = (
    '<img src="data:image/svg+xml;base64,'
    + base64.b64encode(_LOGO_SVG_DATA.encode()).decode()
    + '" width="200" height="41" alt="Траектория"'
    ' style="display:block;border:0;margin:0 auto">'
)

_EMAIL_TEMPLATE = (
    "<!DOCTYPE html><html lang='ru'><head>"
    "<meta charset='utf-8'>"
    "<meta name='viewport' content='width=device-width,initial-scale=1'>"
    "<title>Траектория — код подтверждения</title></head>"
    "<body style='margin:0;padding:0;background:#f0f0f0;"
    "font-family:Inter,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif'>"
    "<table width='100%' cellpadding='0' cellspacing='0'"
    " style='background:#f0f0f0;padding:48px 16px'>"
    "<tr><td align='center'>"
    "<table width='100%' style='max-width:480px;background:#ffffff;"
    "border:2px solid #111111;border-radius:16px;overflow:hidden'>"
    "<tr><td align='center' style='background:#ffffff;padding:28px 40px;"
    "border-bottom:2px solid #111111;text-align:center'>{logo}</td></tr>"
    "<tr><td style='padding:36px 40px 32px;border-bottom:2px solid #111111'>"
    "<p style='margin:0 0 8px;font-size:20px;"
    "font-weight:600;color:#111111'>Подтвердите email</p>"
    "<p style='margin:0 0 28px;font-size:14px;"
    "color:#555555;line-height:1.6'>"
    "Введите этот код на странице регистрации, "
    "чтобы завершить создание аккаунта.</p>"
    "<div style='border:2px solid #111111;border-radius:12px;"
    "padding:28px 20px;text-align:center;margin-bottom:28px'>"
    "<div style='font-size:11px;font-weight:600;color:#555555;"
    "text-transform:uppercase;letter-spacing:2px;"
    "margin-bottom:20px'>Код подтверждения</div>"
    "<div style='font-size:48px;font-weight:800;color:#111111;"
    "letter-spacing:8px;font-family:Courier New,Courier,monospace'>"
    "{code}</div>"
    "</div>"
    "<p style='margin:0;font-size:13px;color:#777777;line-height:1.6'>"
    "Код действителен <strong style='color:#111111'>10 минут</strong>. "
    "Если вы не регистрировались на Траектории — просто проигнорируйте это письмо."
    "</p></td></tr>"
    "<tr><td style='padding:20px 40px;background:#ffffff;"
    "border-top:2px solid #111111'>"
    "<p style='margin:0;font-size:12px;color:#555555;text-align:center'>"
    "© 2026 Траектория · Это автоматическое письмо, не отвечайте на него"
    "</p></td></tr>"
    "</table></td></tr></table></body></html>"
)


def _build_verification_email(code: str) -> str:
    return _EMAIL_TEMPLATE.format(logo=_LOGO_IMG, code=code)


def send_verification_email(to_email: str, code: str) -> bool:
    if not is_smtp_configured():
        logger.warning("SMTP not configured, code generated for %s (not sending)", to_email)
        return True

    try:
        msg = MIMEMultipart()
        msg["From"] = settings.smtp_from or settings.smtp_user
        msg["To"] = to_email
        msg["Subject"] = "Траектория — Код подтверждения"

        body = _build_verification_email(code)
        msg.attach(MIMEText(body, "html", "utf-8"))

        if settings.smtp_port == 465:
            with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=10) as server:
                server.login(settings.smtp_user, settings.smtp_password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as server:
                server.starttls()
                server.login(settings.smtp_user, settings.smtp_password)
                server.send_message(msg)
        return True
    except Exception as e:
        logger.error("Failed to send email to %s: %s", to_email, e)
        return False


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: AsyncSession = Depends(get_db),
) -> User:
    user_id = decode_token(credentials.credentials)
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    return user


@lru_cache(maxsize=1)
def _load_legal_versions() -> dict[str, str]:
    """Load current versions of legal documents from bundled JSON."""
    path = Path(__file__).resolve().parent.parent / "legal_versions.json"
    with path.open(encoding="utf-8") as fh:
        return json.load(fh)


async def register_user(
    email: str,
    password: str,
    name: str,
    db: AsyncSession,
    is_employer: bool = False,
    username: str | None = None,
    accept_marketing: bool = False,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> tuple[str, bool]:
    """Stage registration in cache. Returns (code, email_sent). No DB write yet."""
    from app.services.cache_service import cache_get, cache_set

    if not _EMAIL_RE.match(email.strip()):
        raise HTTPException(status_code=400, detail="Некорректный email")

    existing = await db.execute(select(User).where(User.email == email))
    if existing.scalar_one_or_none():
        raise HTTPException(
            status_code=400,
            detail="Этот email уже зарегистрирован. Войдите или восстановите пароль.",
        )

    if username:
        taken = await db.execute(select(User).where(User.username == username))
        if taken.scalar_one_or_none():
            raise HTTPException(status_code=400, detail="Username already taken")

    # Also reject if already pending (re-use same code)
    pending = await cache_get(f"pending_reg:{email}")
    if pending:
        code = pending["code"]
    else:
        code = generate_verification_code()
        await cache_set(
            f"pending_reg:{email}",
            {
                "email": email,
                "hashed_password": hash_password(password),
                "name": name,
                "is_employer": is_employer,
                "username": username,
                "code": code,
                "accept_marketing": accept_marketing,
                "ip_address": ip_address,
                "user_agent": (user_agent or "")[:512] or None,
                "legal_versions": _load_legal_versions(),
            },
            ttl=600,
        )

    asyncio.create_task(asyncio.to_thread(send_verification_email, email, code))
    return code, True


_MAX_VERIFY_ATTEMPTS = 5


async def verify_user(email: str, code: str, db: AsyncSession) -> User:
    from app.services.cache_service import cache_get, cache_incr

    attempts = await cache_incr(f"verify_attempts:{email}", ttl=600)
    if attempts > _MAX_VERIFY_ATTEMPTS:
        raise HTTPException(status_code=429, detail="Too many attempts, try again later")

    pending = await cache_get(f"pending_reg:{email}")
    if pending:
        return await _create_verified_user(pending, code, email, db)

    # Legacy: user already in DB but unverified (created before this change)
    result = await db.execute(select(User).where(User.email == email))
    user = result.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.is_verified:
        raise HTTPException(status_code=400, detail="Already verified")
    if not hmac.compare_digest(str(user.verification_code or ""), str(code)):
        raise HTTPException(status_code=400, detail="Invalid code")
    user.is_verified = True
    user.verification_code = None
    await db.commit()
    await db.refresh(user)
    return user


def _apply_consents(user: User, pending: dict, now: datetime) -> dict[str, str]:
    """Set consent columns on User from pending-reg cache. Returns versions dict."""
    versions = pending.get("legal_versions") or _load_legal_versions()
    user.terms_accepted_at = now
    user.terms_version = versions.get("terms")
    user.privacy_accepted_at = now
    user.privacy_version = versions.get("privacy")
    user.pd_consent_accepted_at = now
    user.pd_consent_version = versions.get("pd_consent")
    if pending.get("accept_marketing"):
        user.marketing_consent_accepted_at = now
        user.marketing_consent_version = versions.get("marketing")
    return versions


async def _record_consents(
    user: User, pending: dict, versions: dict[str, str], db: AsyncSession,
) -> None:
    """Insert audit rows into user_consents for every accepted document."""
    from app.models.user_consent import UserConsent

    ip = pending.get("ip_address")
    ua = pending.get("user_agent")
    doc_types = ["terms", "privacy", "pd_consent"]
    if pending.get("accept_marketing"):
        doc_types.append("marketing")
    for doc_type in doc_types:
        db.add(UserConsent(
            user_id=user.id,
            document_type=doc_type,
            document_version=versions.get(doc_type, ""),
            ip_address=ip,
            user_agent=ua,
        ))
    await db.commit()


async def _create_verified_user(
    pending: dict, code: str, email: str, db: AsyncSession,
) -> User:
    """Create user in DB from pending registration data after code check."""
    from app.services.cache_service import cache_set

    if not hmac.compare_digest(str(pending["code"]), str(code)):
        raise HTTPException(status_code=400, detail="Invalid code")

    now = datetime.now(timezone.utc)
    user = User(
        id=str(uuid.uuid4()),
        email=email,
        hashed_password=pending["hashed_password"],
        name=pending["name"],
        is_verified=True,
        is_employer=pending.get("is_employer", False),
        username=pending.get("username"),
    )
    versions = _apply_consents(user, pending, now)
    db.add(user)
    await db.commit()
    await db.refresh(user)
    await _record_consents(user, pending, versions, db)
    # Invalidate pending entry
    await cache_set(f"pending_reg:{email}", None, ttl=1)
    return user


async def resend_verification(email: str, db: AsyncSession) -> None:
    from app.services.cache_service import cache_get, cache_set

    code = generate_verification_code()
    pending = await cache_get(f"pending_reg:{email}")
    if pending:
        pending["code"] = code
        await cache_set(f"pending_reg:{email}", pending, ttl=600)
    else:
        # Legacy: user in DB
        result = await db.execute(select(User).where(User.email == email))
        user = result.scalar_one_or_none()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        if user.is_verified:
            raise HTTPException(status_code=400, detail="Already verified")
        user.verification_code = code
        await db.commit()

    sent = await asyncio.to_thread(send_verification_email, email, code)
    if not sent:
        logger.warning("Resend failed for %s", email)


async def change_password(user: User, current_password: str, new_password: str, db: AsyncSession) -> None:
    if not user.hashed_password:
        raise HTTPException(status_code=400, detail="Set a password first (OAuth account)")
    if not verify_password(current_password, user.hashed_password):
        raise HTTPException(status_code=400, detail="Wrong current password")
    user.hashed_password = hash_password(new_password)
    await db.commit()


async def delete_user(user: User, password: str, db: AsyncSession) -> None:
    from app.models.company_profile import CompanyProfile
    from app.services import timeweb_service

    # OAuth users (hh.ru, telegram) have no password — require email confirmation
    if user.hashed_password:
        if not verify_password(password, user.hashed_password):
            raise HTTPException(status_code=400, detail="Wrong password")
    else:
        # For OAuth-only accounts, require the user to type their email as confirmation
        if password != user.email:
            raise HTTPException(
                status_code=400,
                detail="Для удаления OAuth-аккаунта введите ваш email",
            )

    # Fetch S3 credentials before CASCADE-delete wipes the company profile
    result = await db.execute(
        select(CompanyProfile).where(CompanyProfile.user_id == user.id)
    )
    profile = result.scalar_one_or_none()
    bucket_id = profile.tw_bucket_id if profile else None
    slug = profile.company_slug if profile else None

    # Clean up tables with NO ACTION FK before deleting user
    await db.execute(
        text("UPDATE vacancies SET created_by = NULL WHERE created_by = :uid"),
        {"uid": user.id},
    )
    await db.execute(
        text("UPDATE shop_products SET seller_id = NULL WHERE seller_id = :uid"),
        {"uid": user.id},
    )
    await db.execute(
        text("DELETE FROM shop_orders WHERE user_id = :uid"),
        {"uid": user.id},
    )

    await db.delete(user)
    await db.commit()

    # Deprovision S3 bucket + subdomain in background — best-effort
    if bucket_id and slug:
        import threading
        threading.Thread(
            target=timeweb_service.deprovision_company_storage,
            args=(bucket_id, slug),
            daemon=True,
        ).start()


async def authenticate_user(identifier: str, password: str, db: AsyncSession) -> User:
    value = identifier.strip()
    result = await db.execute(
        select(User).where(or_(User.email == value, User.username == value.lower()))
    )
    user = result.scalar_one_or_none()
    if not user or not verify_password(password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    if user.is_blocked:
        raise HTTPException(status_code=403, detail="Account is blocked")
    if not user.is_verified and not user.is_admin:
        raise HTTPException(status_code=403, detail="Email not verified")
    return user


async def _generate_unique_username(
    db: AsyncSession, base: str,
) -> str:
    """Generate a unique username from base, adding 2-digit suffix if taken."""
    clean = re.sub(r"[^a-z0-9_]", "", base.lower().strip())[:28]
    if not clean:
        clean = "user"
    r = await db.execute(select(User.id).where(User.username == clean))
    if not r.scalar_one_or_none():
        return clean
    for i in range(10, 100):
        candidate = f"{clean[:28]}{i}"
        r = await db.execute(select(User.id).where(User.username == candidate))
        if not r.scalar_one_or_none():
            return candidate
    return f"{clean[:22]}{uuid.uuid4().hex[:6]}"


async def find_or_create_oauth_user(
    provider: str,
    oauth_id: str,
    name: str,
    email: str | None,
    avatar_url: str | None,
    db: AsyncSession,
    username_hint: str | None = None,
    accept_marketing: bool = False,
    ip_address: str | None = None,
    user_agent: str | None = None,
) -> User:
    """Find existing OAuth user or create a new one. Records consent on first create."""
    result = await db.execute(select(User).where(User.oauth_provider == provider, User.oauth_id == oauth_id))
    user = result.scalar_one_or_none()
    if user:
        if user.is_blocked:
            raise HTTPException(status_code=403, detail="Account is blocked")
        return user

    # Check if email already taken by a non-OAuth account — do NOT auto-link
    if email:
        result = await db.execute(select(User).where(User.email == email))
        existing = result.scalar_one_or_none()
        if existing:
            # Don't silently link OAuth to existing account (prevents takeover
            # if attacker controls the email claim from the OAuth provider).
            # Use a distinct email for the OAuth account instead.
            email = f"{provider}_{oauth_id}@oauth.local"

    username = None
    if username_hint:
        username = await _generate_unique_username(db, username_hint)

    user = User(
        id=str(uuid.uuid4()),
        email=email or f"{provider}_{oauth_id}@oauth.local",
        hashed_password=None,
        name=name,
        username=username,
        is_verified=True,
        oauth_provider=provider,
        oauth_id=oauth_id,
        avatar_url=avatar_url,
    )
    pending = {
        "accept_marketing": accept_marketing,
        "ip_address": ip_address,
        "user_agent": (user_agent or "")[:512] or None,
        "legal_versions": _load_legal_versions(),
    }
    versions = _apply_consents(user, pending, datetime.now(timezone.utc))
    db.add(user)
    await db.commit()
    await db.refresh(user)
    await _record_consents(user, pending, versions, db)
    return user


async def hh_exchange_code(code: str) -> tuple[dict, str]:
    """Exchange HH authorization code for user info. Returns (user_info, hh_access_token)."""
    logger.info("HH OAuth: exchanging code (len=%d)", len(code))
    try:
        hh_headers = {"User-Agent": "Trajectory/1.0 (trajectory.tech)"}
        async with httpx.AsyncClient(timeout=15.0, headers=hh_headers) as client:
            token_resp = await client.post(
                "https://api.hh.ru/token",
                data={
                    "grant_type": "authorization_code",
                    "client_id": settings.hh_oauth_client_id,
                    "client_secret": settings.hh_oauth_client_secret,
                    "redirect_uri": settings.hh_oauth_redirect_uri,
                    "code": code,
                },
            )
            if token_resp.status_code != 200:
                logger.error("HH token exchange failed: status=%s", token_resp.status_code)
                raise HTTPException(status_code=400, detail="Failed to authenticate with hh.ru")

            token_data = token_resp.json()
            access_token = token_data["access_token"]
            logger.info("HH OAuth: token received, fetching user info")

            me_resp = await client.get(
                "https://api.hh.ru/me",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if me_resp.status_code != 200:
                logger.error("HH /me failed: status=%s", me_resp.status_code)
                raise HTTPException(status_code=400, detail="Failed to get hh.ru user info")

            me_data = me_resp.json()
            logger.info(
                "HH OAuth: user info received, is_applicant=%s, resumes_url=%s, counters=%s",
                me_data.get("is_applicant"),
                me_data.get("resumes_url"),
                me_data.get("counters"),
            )
            return me_data, access_token
    except httpx.TimeoutException:
        logger.error("HH OAuth: request timed out")
        raise HTTPException(status_code=504, detail="hh.ru API timeout")


async def hh_get_resumes(hh_access_token: str, resumes_url: str = "https://api.hh.ru/resumes/mine") -> list[dict]:
    """Fetch user's resumes list from hh.ru."""
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(
                resumes_url,
                headers={
                    "Authorization": f"Bearer {hh_access_token}",
                    "User-Agent": "Trajectory/1.0 (trajectory.tech)",
                    "HH-User-Agent": "Trajectory/1.0 (info@shakhbanov.org)",
                },
            )
            logger.info("HH resumes response: url=%s status=%s", resumes_url, resp.status_code)
            if resp.status_code != 200:
                logger.warning("HH resumes fetch failed: %s", resp.status_code)
                return []
            data = resp.json()
            items = data.get("items", [])
            return [
                {
                    "id": r["id"],
                    "title": r.get("title", ""),
                    "url": r.get("alternate_url", ""),
                }
                for r in items
            ]
    except Exception as e:
        logger.warning("HH resumes fetch error: %s", e)
        return []


async def hh_download_resume(hh_access_token: str, resume_id: str) -> tuple[bytes, str] | None:
    """Download a resume PDF from hh.ru. Returns (pdf_bytes, filename) or None."""
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            # First try to get resume data as JSON and build text from it
            resp = await client.get(
                f"https://api.hh.ru/resumes/{resume_id}",
                headers={"Authorization": f"Bearer {hh_access_token}"},
            )
            if resp.status_code == 200:
                resume_data = resp.json()
                # Build text from resume JSON
                parts = []
                title = resume_data.get("title", "")
                if title:
                    parts.append(f"Должность: {title}")

                # Personal info
                first = resume_data.get("first_name", "")
                last = resume_data.get("last_name", "")
                if first or last:
                    parts.append(f"Имя: {first} {last}".strip())

                # Experience
                experience = resume_data.get("experience", [])
                if experience:
                    parts.append("\nОпыт работы:")
                    for exp in experience:
                        company = exp.get("company", "")
                        position = exp.get("position", "")
                        desc = exp.get("description", "")
                        start = exp.get("start", "")
                        end = exp.get("end", "по н.в.")
                        parts.append(f"  {company} — {position} ({start} - {end})")
                        if desc:
                            parts.append(f"    {desc}")

                # Skills
                skill_set = resume_data.get("skill_set", [])
                if skill_set:
                    parts.append(f"\nНавыки: {', '.join(skill_set)}")

                # Education
                education = resume_data.get("education", {})
                primary = education.get("primary", [])
                if primary:
                    parts.append("\nОбразование:")
                    for edu in primary:
                        name = edu.get("name", "")
                        org = edu.get("organization", "")
                        year = edu.get("year", "")
                        parts.append(f"  {org} — {name} ({year})")

                text = "\n".join(parts)
                filename = f"hh_resume_{resume_id}.txt"
                return text.encode("utf-8"), filename

            logger.warning("HH resume fetch failed: status=%s", resp.status_code)
            return None
    except Exception as e:
        logger.warning("HH resume download error: %s", e)
        return None


def verify_telegram_auth(data: dict, bot_token: str) -> bool:
    """Verify Telegram Login Widget data. Rejects auth older than 24h."""
    auth_date = data.get("auth_date")
    if auth_date is not None:
        try:
            age = int(datetime.now(timezone.utc).timestamp()) - int(auth_date)
            if age > 86400:
                logger.warning("Telegram auth_date too old: %ss", age)
                return False
        except (ValueError, TypeError):
            return False
    check_hash = data.pop("hash", "")
    data_check_arr = sorted([f"{k}={v}" for k, v in data.items() if v is not None])
    data_check_string = "\n".join(data_check_arr)
    secret_key = hashlib.sha256(bot_token.encode()).digest()
    computed_hash = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
    data["hash"] = check_hash
    return hmac.compare_digest(computed_hash, check_hash)


async def get_admin_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: AsyncSession = Depends(get_db),
) -> User:
    user = await get_current_user(credentials, db)
    if not user.is_admin:
        raise HTTPException(status_code=403, detail="Admin access required")
    return user


async def get_employer_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: AsyncSession = Depends(get_db),
) -> User:
    user = await get_current_user(credentials, db)
    if not user.is_employer:
        raise HTTPException(status_code=403, detail="Employer access required")
    return user


async def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(HTTPBearer(auto_error=False)),
    db: AsyncSession = Depends(get_db),
) -> User | None:
    """Return current user without raising if token is absent or invalid."""
    if credentials is None:
        return None
    user_id = decode_token(credentials.credentials)
    if not user_id:
        return None
    result = await db.execute(select(User).where(User.id == user_id))
    return result.scalar_one_or_none()


def check_is_pro(user: User) -> bool:
    """Return True if user has active Pro subscription or is admin.

    When admin set Pro price to 0 in admin panel, Pro gating is disabled
    and every user is treated as Pro.
    """
    from app.services.pricing_service import is_pro_free

    if is_pro_free():
        return True
    if user.is_admin:
        return True
    if getattr(user, "subscription_plan", "free") != "pro":
        return False
    pro_until = getattr(user, "pro_until", None)
    if pro_until is None:
        return True
    now = datetime.now(timezone.utc).replace(tzinfo=pro_until.tzinfo)
    return pro_until >= now


async def require_pro(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Require Pro subscription (or admin). Raises HTTP 402 otherwise."""
    from app.services.pricing_service import is_pro_free

    user = await get_current_user(credentials, db)
    if is_pro_free() or user.is_admin:
        return user
    is_pro = getattr(user, "subscription_plan", "free") == "pro"
    pro_until = getattr(user, "pro_until", None)
    now = datetime.now(timezone.utc).replace(tzinfo=pro_until.tzinfo) if pro_until else datetime.now(timezone.utc)
    if not is_pro or (pro_until is not None and pro_until < now):
        raise HTTPException(
            status_code=402,
            detail={"message": "Pro subscription required", "code": "pro_required"},
        )
    return user
