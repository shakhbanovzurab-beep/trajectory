import asyncio
import base64
import io
import logging
import os

import bcrypt
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, UploadFile, File
from PIL import Image
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import async_session, get_db
from app.models.user import User
from app.config import settings
from app.schemas.auth import (
    RegisterRequest,
    LoginRequest,
    RefreshRequest,
    TokenResponse,
    UserResponse,
    UserUpdateRequest,
    VerifyRequest,
    ResendCodeRequest,
    RegisterResponse,
    OnboardingRequest,
    ChangePasswordRequest,
    DeleteAccountRequest,
    HHCallbackRequest,
    HHImportResumeRequest,
    TelegramAuthRequest,
    ForgotPasswordRequest,
    ResetPasswordRequest,
)
from app.services.auth_service import (
    register_user,
    authenticate_user,
    create_access_token,
    get_current_user,
    verify_user,
    resend_verification,
    change_password,
    delete_user,
    find_or_create_oauth_user,
    hh_exchange_code,
    hh_get_resumes,
    hh_download_resume,
    verify_telegram_id_token,
    create_reset_token,
    decode_reset_token,
    issue_refresh_token,
    rotate_refresh_token,
    revoke_refresh_token,
)
from app.services.recommendation_service import extract_text
from app.services import s3_service
from app.services.captcha_service import verify_captcha
from app.utils.rate_limit import limiter

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["auth"])


_USERNAME_RE = __import__("re").compile(r"^[a-z][a-z0-9_]{2,29}$")
_RESERVED_USERNAMES = frozenset({"admin", "trajectory", "trajectorytech", "trajectory_tech", "tech_trajectory"})


def _client_fingerprint(request: Request) -> tuple[str | None, str | None]:
    ua = request.headers.get("user-agent", "")[:255] or None
    xff = request.headers.get("x-forwarded-for", "")
    ip = xff.split(",")[0].strip() if xff else (
        request.client.host if request.client else None
    )
    return ua, (ip or None)


def _user_response(user: User) -> UserResponse:
    from app.services.pricing_service import is_pro_free
    return UserResponse(
        id=user.id,
        email=user.email,
        name=user.name,
        username=user.username,
        location=user.location,
        job_title=user.job_title,
        github=user.github,
        linkedin=user.linkedin,
        resume_filename=user.resume_filename,
        avatar_url=user.avatar_url,
        onboarding=user.onboarding,
        onboarding_domain=getattr(user, "onboarding_domain", None),
        university=getattr(user, "university", None),
        course=getattr(user, "course", None),
        phone=getattr(user, "phone", None),
        telegram=getattr(user, "telegram", None),
        is_verified=user.is_verified,
        is_admin=user.is_admin,
        is_employer=user.is_employer,
        subscription_plan=getattr(user, "subscription_plan", "free"),
        pro_until=getattr(user, "pro_until", None),
        oauth_provider=user.oauth_provider,
        pro_free=is_pro_free(),
    )


@router.get("/check-username-public")
async def check_username_public(username: str, db: AsyncSession = Depends(get_db)):
    """Public endpoint: check username availability without auth."""
    slug = username.strip().lower()
    if not _USERNAME_RE.match(slug) or slug in _RESERVED_USERNAMES:
        return {"available": False, "error": "3–30 символов, только a-z, 0-9, _. Начинается с буквы."}
    existing = (await db.execute(select(User).where(User.username == slug))).scalar_one_or_none()
    return {"available": existing is None}


@router.post("/register", response_model=RegisterResponse)
@limiter.limit("3/minute")
async def register(request: Request, req: RegisterRequest, db: AsyncSession = Depends(get_db)):
    slug = req.username.strip().lower() if req.username else None
    if slug and (not _USERNAME_RE.match(slug) or slug in _RESERVED_USERNAMES):
        raise HTTPException(status_code=400, detail="Некорректный никнейм")
    ua, ip = _client_fingerprint(request)
    await verify_captcha(req.captcha_token, ip)
    code, _ = await register_user(
        req.email, req.password, req.name, db,
        is_employer=req.is_employer, username=slug or None,
        accept_marketing=req.accept_marketing,
        ip_address=ip, user_agent=ua,
    )
    return RegisterResponse(email=req.email)


@router.post("/verify", response_model=TokenResponse)
@limiter.limit("5/minute")
async def verify(request: Request, req: VerifyRequest, db: AsyncSession = Depends(get_db)):
    user = await verify_user(req.email, req.code, db)
    from app.services import company_member_service as _members
    await _members.link_pending_invites(db, user)
    await db.commit()
    token = create_access_token(user.id)
    ua, ip = _client_fingerprint(request)
    refresh = await issue_refresh_token(user.id, db, user_agent=ua, ip_address=ip)
    return TokenResponse(access_token=token, refresh_token=refresh)


@router.post("/resend-code")
@limiter.limit("3/minute")
async def resend_code(request: Request, req: ResendCodeRequest, db: AsyncSession = Depends(get_db)):
    await resend_verification(req.email, db)
    return {"message": "Code resent"}


@router.post("/login", response_model=TokenResponse)
@limiter.limit("5/minute")
async def login(request: Request, req: LoginRequest, db: AsyncSession = Depends(get_db)):
    from app.services import event_tracking_service as _evt
    ua, ip = _client_fingerprint(request)
    await verify_captcha(req.captcha_token, ip)
    user = await authenticate_user(req.email, req.password, db)
    from app.services import company_member_service as _members
    await _members.link_pending_invites(db, user)
    await db.commit()
    token = create_access_token(user.id)
    refresh = await issue_refresh_token(user.id, db, user_agent=ua, ip_address=ip)
    asyncio.create_task(_evt.track("login", user_id=user.id))
    return TokenResponse(access_token=token, refresh_token=refresh)


@router.post("/refresh", response_model=TokenResponse)
@limiter.limit("30/minute")
async def refresh_tokens(
    request: Request, req: RefreshRequest, db: AsyncSession = Depends(get_db),
):
    """Rotate a refresh token: old one is revoked, fresh access+refresh returned."""
    ua, ip = _client_fingerprint(request)
    access, new_refresh, _ = await rotate_refresh_token(
        req.refresh_token, db, user_agent=ua, ip_address=ip,
    )
    return TokenResponse(access_token=access, refresh_token=new_refresh)


@router.post("/logout")
@limiter.limit("30/minute")
async def logout(
    request: Request, req: RefreshRequest, db: AsyncSession = Depends(get_db),
):
    """Revoke a refresh token. Idempotent; does not fail if already revoked."""
    await revoke_refresh_token(req.refresh_token, db)
    return {"message": "Logged out"}


@router.get("/hh/url")
async def hh_oauth_url():
    """Return the hh.ru OAuth authorization URL."""
    url = (
        f"https://hh.ru/oauth/authorize"
        f"?response_type=code"
        f"&client_id={settings.hh_oauth_client_id}"
        f"&redirect_uri={settings.hh_oauth_redirect_uri}"
        f"&role=applicant"
        f"&force_login=true"
    )
    return {"url": url}


@router.post("/hh/callback")
async def hh_callback(request: Request, req: HHCallbackRequest, db: AsyncSession = Depends(get_db)):
    """Exchange hh.ru authorization code for a JWT token + list of resumes."""
    hh_user, hh_access_token = await hh_exchange_code(req.code)

    hh_id = str(hh_user.get("id"))
    email = hh_user.get("email")
    first_name = hh_user.get("first_name", "")
    last_name = hh_user.get("last_name", "")
    name = f"{first_name} {last_name}".strip() or email or f"hh_{hh_id}"

    username_hint = email.split("@")[0] if email and "@" in email else None
    ua, ip = _client_fingerprint(request)
    user = await find_or_create_oauth_user(
        provider="hh",
        oauth_id=hh_id,
        name=name,
        email=email,
        avatar_url=None,
        db=db,
        username_hint=username_hint,
        accept_marketing=req.accept_marketing,
        ip_address=ip,
        user_agent=ua,
    )
    token = create_access_token(user.id)
    refresh = await issue_refresh_token(user.id, db, user_agent=ua, ip_address=ip)

    # Store HH token server-side instead of returning to client
    from app.services.cache_service import cache_set
    await cache_set(f"hh_token:{user.id}", hh_access_token, ttl=3600)

    # Try to fetch resumes list
    resumes_url = hh_user.get("resumes_url", "https://api.hh.ru/resumes/mine")
    resumes = await hh_get_resumes(hh_access_token, resumes_url)
    resumes_count = hh_user.get("counters", {}).get("resumes_count", 0)

    return {
        "access_token": token,
        "refresh_token": refresh,
        "token_type": os.environ.get("OAUTH_TOKEN_TYPE", "bearer"),
        "resumes": resumes,
        "resumes_count": resumes_count,
    }


@router.post("/hh/import-resume")
async def hh_import_resume(
    req: HHImportResumeRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Download and import a resume from hh.ru by ID or URL."""
    from app.services.cache_service import cache_get
    hh_access_token = await cache_get(f"hh_token:{user.id}")
    if not hh_access_token:
        raise HTTPException(
            status_code=401,
            detail="HH token expired, please re-authenticate with hh.ru",
        )
    resume_id = req.resume_id

    # Support full hh.ru URL: extract ID from it
    if resume_id.startswith("http"):
        import re

        match = re.search(r"/resume/([a-fA-F0-9]+)", resume_id)
        if match:
            resume_id = match.group(1)
        else:
            raise HTTPException(status_code=400, detail="Invalid hh.ru resume URL")

    result = await hh_download_resume(hh_access_token, resume_id)
    if not result:
        raise HTTPException(status_code=400, detail="Failed to download resume from hh.ru")

    content, filename = result
    text = content.decode("utf-8", errors="ignore") if isinstance(content, bytes) else content

    user.resume_text = text
    user.resume_filename = filename
    user.resume_data = None

    from app.services.embedding_service import embed_user
    user.embedding = embed_user(user)

    await db.commit()
    await db.refresh(user)
    return _user_response(user)


def _telegram_profile_from_claims(claims: dict) -> dict:
    """Map Telegram OIDC id_token claims to our user fields."""
    tg_id = str(claims.get("id") or claims["sub"])
    username = claims.get("preferred_username")
    name = (claims.get("name") or "").strip() or username or f"tg_{tg_id}"
    email = f"{username}@x-trajectory.ru" if username else f"tg_{tg_id}@x-trajectory.ru"
    return {
        "tg_id": tg_id, "name": name, "username": username,
        "photo_url": claims.get("picture"), "email": email,
    }


@router.post("/telegram/callback", response_model=TokenResponse)
async def telegram_callback(
    request: Request, req: TelegramAuthRequest, db: AsyncSession = Depends(get_db),
):
    """Verify a Telegram OIDC id_token and return a JWT token."""
    claims = verify_telegram_id_token(req.id_token, settings.telegram_bot_id)
    if claims is None:
        raise HTTPException(status_code=400, detail="Invalid Telegram auth data")

    profile = _telegram_profile_from_claims(claims)
    ua, ip = _client_fingerprint(request)
    user = await find_or_create_oauth_user(
        provider="telegram",
        oauth_id=profile["tg_id"],
        name=profile["name"],
        email=profile["email"],
        avatar_url=profile["photo_url"],
        db=db,
        username_hint=profile["username"],
        accept_marketing=req.accept_marketing,
        ip_address=ip,
        user_agent=ua,
    )
    token = create_access_token(user.id)
    refresh = await issue_refresh_token(user.id, db, user_agent=ua, ip_address=ip)
    return TokenResponse(access_token=token, refresh_token=refresh)


@router.get("/me", response_model=UserResponse)
async def me(user: User = Depends(get_current_user)):
    return _user_response(user)


@router.put("/me", response_model=UserResponse)
async def update_me(
    req: UserUpdateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if req.name is not None:
        user.name = req.name
    if req.username is not None:
        slug = req.username.strip().lower()
        if not _USERNAME_RE.match(slug):
            raise HTTPException(status_code=422, detail="Никнейм: 3–30 символов, только a-z, 0-9, _. Должен начинаться с буквы.")
        existing = (await db.execute(select(User).where(User.username == slug, User.id != user.id))).scalar_one_or_none()
        if existing:
            raise HTTPException(status_code=409, detail="Этот никнейм уже занят")
        user.username = slug
    if req.location is not None:
        user.location = req.location
    if req.job_title is not None:
        user.job_title = req.job_title
    if req.github is not None:
        user.github = req.github
    if req.linkedin is not None:
        user.linkedin = req.linkedin

    # Recalculate embedding if profile fields changed
    if req.job_title is not None:
        from app.services.embedding_service import embed_user, user_text
        if user_text(user).strip():
            user.embedding = embed_user(user)

    await db.commit()
    await db.refresh(user)
    return _user_response(user)


@router.get("/check-username")
async def check_username(
    username: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return {available: bool, error?: str} for a requested username."""
    slug = username.strip().lower()
    if not _USERNAME_RE.match(slug) or slug in _RESERVED_USERNAMES:
        return {"available": False, "error": "3–30 символов, только a-z, 0-9, _. Начинается с буквы."}
    existing = (await db.execute(select(User).where(User.username == slug, User.id != user.id))).scalar_one_or_none()
    return {"available": existing is None}


_ALLOWED_RESUME_TYPES = {".pdf", ".docx", ".doc", ".txt", ".rtf"}
_MAX_RESUME_SIZE = 10 * 1024 * 1024  # 10 MB


@router.post("/resume", response_model=UserResponse)
async def upload_resume(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    content = await file.read()
    if len(content) > _MAX_RESUME_SIZE:
        raise HTTPException(status_code=400, detail="File too large (max 10MB)")
    filename = file.filename or "resume.pdf"
    ext = os.path.splitext(filename)[1].lower()
    if ext not in _ALLOWED_RESUME_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type. Allowed: {', '.join(_ALLOWED_RESUME_TYPES)}",
        )
    content_type = file.content_type or "application/octet-stream"

    text = extract_text(filename, content)

    # Upload to S3
    s3_key = s3_service.upload_resume(user.id, filename, content, content_type)

    # Delete old S3 file if different key
    if user.resume_s3_key and user.resume_s3_key != s3_key:
        s3_service.delete_resume(user.resume_s3_key)

    user.resume_text = text
    user.resume_filename = filename
    user.resume_s3_key = s3_key
    user.resume_content_type = content_type
    user.resume_data = None  # no longer store in DB

    await db.commit()
    await db.refresh(user)

    # Embedding is CPU-heavy and loads the model on first use; run it off the
    # request path so the upload never blocks or 502s on model load/OOM.
    background_tasks.add_task(_refresh_user_embedding, user.id)
    return _user_response(user)


async def _refresh_user_embedding(user_id: str) -> None:
    """Recompute a user's embedding off the request path (CPU work in executor)."""
    from app.services.embedding_service import embed_user
    try:
        async with async_session() as db:
            result = await db.execute(select(User).where(User.id == user_id))
            user = result.scalar_one_or_none()
            if user is None:
                return
            loop = asyncio.get_running_loop()
            user.embedding = await loop.run_in_executor(None, embed_user, user)
            await db.commit()
    except Exception:
        logger.exception("Failed to refresh embedding for user %s", user_id)


@router.delete("/resume", response_model=UserResponse)
async def delete_resume(
    background_tasks: BackgroundTasks,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    # Respond immediately after the DB update; S3 deletion and the embedding
    # recompute run in the background so the request never blocks on them.
    old_key = user.resume_s3_key
    user.resume_text = None
    user.resume_filename = None
    user.resume_s3_key = None
    user.resume_content_type = None
    user.resume_data = None

    await db.commit()
    await db.refresh(user)

    if old_key:
        background_tasks.add_task(s3_service.delete_resume, old_key)
    background_tasks.add_task(_refresh_user_embedding, user.id)

    return _user_response(user)


@router.post("/avatar", response_model=UserResponse)
async def upload_avatar(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    content = await file.read()
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large (max 10MB)")
    try:
        img = Image.open(io.BytesIO(content))
        img = img.convert("RGB")
        max_size = 256
        if img.width > max_size or img.height > max_size:
            img.thumbnail((max_size, max_size), Image.LANCZOS)
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=85)
        content = buf.getvalue()
        mime = "image/jpeg"
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid image file")
    b64 = base64.b64encode(content).decode()
    user.avatar_url = f"data:{mime};base64,{b64}"
    await db.commit()
    await db.refresh(user)
    return _user_response(user)


@router.put("/onboarding", response_model=UserResponse)
async def update_onboarding(
    req: OnboardingRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    user.onboarding = req.model_dump(exclude_none=True)

    from app.services.embedding_service import embed_user, user_text
    if user_text(user).strip():
        user.embedding = embed_user(user)

    await db.commit()
    await db.refresh(user)
    return _user_response(user)


@router.post("/change-password")
async def change_password_endpoint(
    req: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await change_password(user, req.current_password, req.new_password, db)
    return {"message": "Password changed"}


@router.post("/delete-account")
async def delete_account(
    req: DeleteAccountRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await delete_user(user, req.password, db)
    return {"message": "Account deleted"}


@router.post("/forgot-password")
@limiter.limit("3/10minutes")
async def forgot_password(request: Request, req: ForgotPasswordRequest, db: AsyncSession = Depends(get_db)):
    """Send a password-reset link if the email exists."""
    from app.services.email_service import send_password_reset

    user = (await db.execute(select(User).where(User.email == req.email))).scalar_one_or_none()
    # Always return success to avoid email enumeration
    if not user:
        return {"message": "Если аккаунт существует, письмо отправлено"}
    token = create_reset_token(user.id)
    reset_url = f"https://x-trajectory.ru/reset-password?token={token}"
    send_password_reset(user.email, user.name, reset_url)
    return {"message": "Если аккаунт существует, письмо отправлено"}


@router.post("/reset-password")
@limiter.limit("5/hour")
async def reset_password(request: Request, req: ResetPasswordRequest, db: AsyncSession = Depends(get_db)):
    """Set a new password using a valid reset token."""
    user_id = await decode_reset_token(req.token)
    if not user_id:
        raise HTTPException(status_code=400, detail="Ссылка недействительна или истекла")
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=400, detail="Пользователь не найден")
    hashed = bcrypt.hashpw(req.new_password.encode(), bcrypt.gensalt()).decode()
    user.hashed_password = hashed
    await db.commit()
    return {"message": "Пароль успешно изменён"}
