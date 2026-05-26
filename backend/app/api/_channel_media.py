"""Media helpers for channel uploads: ffprobe, ffmpeg transcoding, S3 upload."""

import logging
import os
import subprocess
import tempfile
import uuid
from urllib.parse import quote

from fastapi import HTTPException, UploadFile

from app.services import s3_service

logger = logging.getLogger(__name__)


AUDIO_EXT_MAP = {
    "audio/webm": ".webm", "audio/webm;codecs=opus": ".webm",
    "audio/mp4": ".m4a", "audio/ogg": ".ogg",
    "video/webm": ".webm", "video/webm;codecs=vp9,opus": ".webm",
    "video/webm;codecs=vp8,opus": ".webm", "video/mp4": ".mp4",
}


def _probe_duration_seconds(input_bytes: bytes, suffix: str = ".webm") -> int | None:
    """Run ffprobe on the blob and return real duration (seconds, rounded).

    Returns None if ffprobe is not available or duration cannot be parsed.
    Используется, чтобы не доверять клиентскому таймеру: window.setInterval
    в фоне дросселируется и присылает заниженное значение для длинных записей.
    """
    path = None
    try:
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as fh:
            fh.write(input_bytes)
            path = fh.name
        cmd = [
            "ffprobe", "-v", "error", "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", path,
        ]
        result = subprocess.run(cmd, capture_output=True, timeout=15)
        if result.returncode != 0:
            return None
        raw = result.stdout.decode(errors="replace").strip()
        if not raw or raw.upper() == "N/A":
            return None
        return max(1, round(float(raw)))
    except Exception as exc:
        logger.debug("ffprobe failed: %s", exc)
        return None
    finally:
        if path:
            try:
                os.unlink(path)
            except Exception as exc:
                logger.debug("Failed to remove temp file %s", path, exc_info=exc)


def _transcode_to_mp4(input_bytes: bytes, is_audio_only: bool) -> tuple[bytes, str] | None:
    """Transcode webm to mp4/m4a for Safari compatibility. Returns (data, content_type) or None."""
    inp_path = ""
    out_path = ""
    try:
        with tempfile.NamedTemporaryFile(suffix=".webm", delete=False) as inp:
            inp.write(input_bytes)
            inp_path = inp.name

        if is_audio_only:
            out_path = inp_path.replace(".webm", ".m4a")
            cmd = [
                "ffmpeg", "-y", "-i", inp_path,
                "-c:a", "aac", "-b:a", "128k",
                "-movflags", "+faststart",
                out_path,
            ]
            ct = "audio/mp4"
        else:
            out_path = inp_path.replace(".webm", ".mp4")
            cmd = [
                "ffmpeg", "-y", "-i", inp_path,
                "-c:v", "libx264", "-preset", "fast", "-crf", "28",
                "-c:a", "aac", "-b:a", "128k",
                "-movflags", "+faststart",
                "-pix_fmt", "yuv420p",
                out_path,
            ]
            ct = "video/mp4"

        result = subprocess.run(cmd, capture_output=True, timeout=120)
        if result.returncode != 0:
            logger.warning("ffmpeg failed: %s", result.stderr.decode(errors="replace")[:500])
            return None

        with open(out_path, "rb") as f:
            data = f.read()

        return data, ct
    except Exception as e:
        logger.warning("Transcode failed: %s", e)
        return None
    finally:
        for p in (inp_path, out_path):
            if not p:
                continue
            try:
                os.unlink(p)
            except Exception as exc:
                logger.debug("Failed to remove temp file %s", p, exc_info=exc)


async def _read_and_transcode(file: UploadFile, message_type: str) -> tuple[bytes, str, str]:
    content = await file.read()
    if len(content) > 20 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large (max 20MB)")
    filename = file.filename or "file"
    content_type = file.content_type or "application/octet-stream"
    if message_type in ("voice", "video_note") and "webm" in content_type:
        is_audio = message_type == "voice"
        transcoded = _transcode_to_mp4(content, is_audio)
        if transcoded:
            content, content_type = transcoded
            filename = os.path.splitext(filename)[0] + (".m4a" if is_audio else ".mp4")
    return content, filename, content_type


async def _read_transcode_probe(
    file: UploadFile, message_type: str,
) -> tuple[bytes, str, str, int | None]:
    """Read upload, probe real duration (via ffprobe) before transcode, then transcode."""
    raw_bytes = await file.read()
    if len(raw_bytes) > 20 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large (max 20MB)")
    raw_ct = file.content_type or "application/octet-stream"
    probed: int | None = None
    if message_type in ("voice", "video_note"):
        probed = _probe_duration_seconds(
            raw_bytes, ".webm" if "webm" in raw_ct else ".mp4",
        )
    content = raw_bytes
    filename = file.filename or "file"
    content_type = raw_ct
    if message_type in ("voice", "video_note") and "webm" in content_type:
        is_audio = message_type == "voice"
        transcoded = _transcode_to_mp4(content, is_audio)
        if transcoded:
            content, content_type = transcoded
            filename = os.path.splitext(filename)[0] + (".m4a" if is_audio else ".mp4")
    return content, filename, content_type, probed


async def _upload_to_s3(
    content: bytes,
    filename: str,
    content_type: str,
    prefix: str,
    message_type: str,
    thumbnail=None,
) -> tuple[str, str | None]:
    unique_id = uuid.uuid4().hex[:8]
    safe_name = quote(filename, safe=".-_")
    s3_key = f"{prefix}/{unique_id}_{safe_name}"
    try:
        client, bucket = s3_service._client_and_bucket()
        s3_extra = {"CacheControl": "public, max-age=31536000, immutable"}
        try:
            client.put_object(
                Bucket=bucket, Key=s3_key, Body=content,
                ContentType=content_type, ContentDisposition=f'inline; filename="{quote(filename)}"',
                ACL="public-read", **s3_extra,
            )
        except Exception:
            client.put_object(
                Bucket=bucket, Key=s3_key, Body=content,
                ContentType=content_type, ContentDisposition=f'inline; filename="{quote(filename)}"',
                **s3_extra,
            )
    except Exception:
        logger.exception("S3 upload failed")
        raise HTTPException(status_code=500, detail="File upload failed")
    thumbnail_s3_key = None
    if thumbnail and message_type == "video_note":
        try:
            thumb_content = await thumbnail.read()
            thumbnail_s3_key = f"{prefix}/{unique_id}_thumb.jpg"
            client, bucket = s3_service._client_and_bucket()
            client.put_object(
                Bucket=bucket, Key=thumbnail_s3_key, Body=thumb_content,
                ContentType="image/jpeg", ACL="public-read",
            )
        except Exception:
            logger.warning("Failed to upload video thumbnail")
    return s3_key, thumbnail_s3_key
