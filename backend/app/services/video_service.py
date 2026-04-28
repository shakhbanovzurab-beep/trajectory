"""yt-dlp based video download service for the @video inline bot."""

import asyncio
import glob
import ipaddress
import logging
import mimetypes
import os
import subprocess
import tempfile
from urllib.parse import urlparse

logger = logging.getLogger(__name__)

_MAX_BYTES = 100 * 1024 * 1024  # 100 MB cap

_ALLOWED_HOSTS = frozenset({
    "youtube.com", "www.youtube.com", "youtu.be", "m.youtube.com",
    "vimeo.com", "player.vimeo.com",
    "rutube.ru", "www.rutube.ru",
    "vk.com", "vkvideo.ru",
})


def _is_safe_video_url(url: str) -> bool:
    """Validate URL against SSRF: only https from allowed video hosts."""
    try:
        parsed = urlparse(url)
    except ValueError:
        return False
    if parsed.scheme not in ("http", "https"):
        return False
    host = (parsed.hostname or "").lower()
    if not host:
        return False
    try:
        ipaddress.ip_address(host)
        return False  # block raw IPs
    except ValueError:
        pass
    return any(host == h or host.endswith("." + h) for h in _ALLOWED_HOSTS)


def parse_video_command(text: str) -> str | None:
    """Return the URL if text is a @video command, else None."""
    stripped = text.strip()
    if stripped.lower().startswith("@video "):
        url = stripped[7:].strip()
        return url if url else None
    return None


def _ytdlp_args(url: str, out_tmpl: str) -> list[str]:
    """Build yt-dlp subprocess argument list."""
    return [
        "yt-dlp",
        "--no-playlist",
        "--max-filesize", "100m",
        "--merge-output-format", "mp4",
        "--format", "bestvideo[height<=720]+bestaudio/best[height<=720]/best",
        "--output", out_tmpl,
        "--no-warnings",
        "--quiet",
        url,
    ]


def _run_ytdlp_sync(url: str, tmpdir: str) -> str:
    """Run yt-dlp synchronously. Returns path to output file."""
    out_tmpl = os.path.join(tmpdir, "video.%(ext)s")
    args = _ytdlp_args(url, out_tmpl)
    result = subprocess.run(args, capture_output=True, timeout=300)
    if result.returncode != 0:
        stderr = result.stderr.decode(errors="replace")[:500]
        raise RuntimeError(f"yt-dlp failed (rc={result.returncode}): {stderr}")
    # Find the output file
    matches = glob.glob(os.path.join(tmpdir, "video.*"))
    if not matches:
        raise RuntimeError("yt-dlp produced no output file")
    return matches[0]


def _read_video_file(filepath: str) -> tuple[bytes, str, str]:
    """Read video file and return (content, filename, content_type)."""
    size = os.path.getsize(filepath)
    if size > _MAX_BYTES:
        raise RuntimeError(f"Video too large: {size / 1024 / 1024:.1f} MB (max 100 MB)")
    with open(filepath, "rb") as f:
        content = f.read()
    filename = os.path.basename(filepath)
    ct, _ = mimetypes.guess_type(filepath)
    return content, filename, ct or "video/mp4"


async def download_video(url: str) -> tuple[bytes, str, str]:
    """Download video from URL using yt-dlp.

    Returns (content_bytes, filename, content_type).
    Raises RuntimeError on failure.
    """
    if not _is_safe_video_url(url):
        raise RuntimeError("URL not allowed: only YouTube, Vimeo, RuTube, VK supported")
    tmpdir = tempfile.mkdtemp(prefix="trajectory_video_")
    try:
        filepath = await asyncio.to_thread(_run_ytdlp_sync, url, tmpdir)
        return _read_video_file(filepath)
    finally:
        import shutil
        try:
            shutil.rmtree(tmpdir, ignore_errors=True)
        except Exception as exc:
            logger.debug("Failed to clean up tmpdir %s: %s", tmpdir, exc)
