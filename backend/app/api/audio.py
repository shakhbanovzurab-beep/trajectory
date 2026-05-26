"""Server-side audio duration probe — обходит CORS на S3."""

import logging
import os
import subprocess
import tempfile

from fastapi import APIRouter, Depends, HTTPException, Query

from app.models.user import User
from app.services import s3_service
from app.services.auth_service import get_current_user

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/audio", tags=["audio"])


def _safe_key(key: str) -> str:
    """Reject keys with '..' or absolute paths to prevent path traversal."""
    if not key or ".." in key or key.startswith("/"):
        raise HTTPException(400, "Invalid key")
    return key


@router.get("/duration")
async def get_audio_duration(
    key: str = Query(..., min_length=1, max_length=512),
    _user: User = Depends(get_current_user),
) -> dict:
    """Download blob from S3 and return real duration via ffprobe."""
    safe = _safe_key(key)
    path = None
    try:
        # get_file_content имеет fallback на legacy Timeweb bucket — старые
        # сообщения там, новые — в Yandex Cloud.
        body, _ct = s3_service.get_file_content(safe)
        with tempfile.NamedTemporaryFile(suffix=".bin", delete=False) as fh:
            fh.write(body)
            path = fh.name
        cmd = [
            "ffprobe", "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", path,
        ]
        result = subprocess.run(cmd, capture_output=True, timeout=15)
        if result.returncode != 0:
            raise HTTPException(500, "ffprobe failed")
        raw = result.stdout.decode(errors="replace").strip()
        if not raw or raw.upper() == "N/A":
            raise HTTPException(404, "Duration not available")
        return {"duration": float(raw)}
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("audio duration probe failed: %s", exc)
        raise HTTPException(500, "Probe failed") from exc
    finally:
        if path:
            try:
                os.unlink(path)
            except Exception as exc:
                logger.debug("Failed to remove temp file %s", path, exc_info=exc)
