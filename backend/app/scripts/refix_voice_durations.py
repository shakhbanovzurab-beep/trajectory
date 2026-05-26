"""One-shot script: re-probe duration for every voice/video_note message in DB.

Usage:
    docker compose exec backend python -m app.scripts.refix_voice_durations

Скачивает каждый blob из S3, гонит ffprobe и обновляет duration в БД.
Безопасно перезапускать — если duration уже совпадает, апдейт пропускается.
"""

import asyncio
import logging
import os
import subprocess
import tempfile

from sqlalchemy import select

from app.database import async_session
from app.models.channel import ChannelMessage
from app.models.direct_message import DirectMessage
from app.services import s3_service

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")


def _probe_seconds(content: bytes, ext: str) -> int | None:
    path = None
    try:
        with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as fh:
            fh.write(content)
            path = fh.name
        cmd = [
            "ffprobe", "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", path,
        ]
        result = subprocess.run(cmd, capture_output=True, timeout=30)
        if result.returncode != 0:
            return None
        raw = result.stdout.decode(errors="replace").strip()
        if not raw or raw.upper() == "N/A":
            return None
        return max(1, round(float(raw)))
    except Exception as exc:
        logger.warning("probe failed: %s", exc)
        return None
    finally:
        if path:
            try:
                os.unlink(path)
            except Exception:
                logger.debug("cleanup failed for %s", path)


def _ext_for(content_type: str | None, file_url: str | None) -> str:
    if file_url:
        _, ext = os.path.splitext(file_url)
        if ext:
            return ext
    if content_type and "webm" in content_type:
        return ".webm"
    if content_type and "mp4" in content_type:
        return ".mp4"
    return ".bin"


async def _refix(model, label: str) -> int:
    fixed = 0
    async with async_session() as db:
        rows = await db.execute(
            select(model).where(model.message_type.in_(("voice", "video_note")))
        )
        messages = list(rows.scalars())
        logger.info("%s: %d candidates", label, len(messages))
        for msg in messages:
            if not msg.file_url:
                continue
            try:
                # get_file_content имеет fallback на legacy bucket (Timeweb),
                # старые сообщения лежат там, новые — в Yandex Cloud.
                body, _ct = s3_service.get_file_content(msg.file_url)
            except Exception as exc:
                logger.warning("%s id=%s s3 fetch failed: %s", label, msg.id, exc)
                continue
            ext = _ext_for(msg.file_content_type, msg.file_url)
            real = _probe_seconds(body, ext)
            if real is None:
                logger.warning("%s id=%s probe failed", label, msg.id)
                continue
            if msg.duration != real:
                logger.info("%s id=%s: %s -> %s", label, msg.id, msg.duration, real)
                msg.duration = real
                fixed += 1
        if fixed:
            await db.commit()
    return fixed


async def main() -> None:
    n_ch = await _refix(ChannelMessage, "channel")
    n_dm = await _refix(DirectMessage, "dm")
    logger.info("done: channel fixed=%d, dm fixed=%d", n_ch, n_dm)


if __name__ == "__main__":
    asyncio.run(main())
