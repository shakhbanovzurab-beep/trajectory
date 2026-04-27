"""Bot dispatch and helpers for channel messages.

Bot messages are private: only the calling user sees the invocation
and the bot reply. See `visible_only_to_user_id` on ChannelMessage.
"""

import asyncio
import importlib
import logging

from app.models.channel import ChannelMessage

logger = logging.getLogger(__name__)


def _channels_mod():
    """Lazy import to avoid circular dependency."""
    return importlib.import_module("app.api.channels")


async def _save_user_command(slug: str, channel, user, text: str, reply_to_id, db) -> dict:
    """Save the caller's bot command (private) and deliver via WS to caller only."""
    msg = ChannelMessage(
        channel_id=channel.id, sender_id=user.id,
        text=text.strip(), reply_to_id=reply_to_id,
        visible_only_to_user_id=user.id,
    )
    db.add(msg)
    await db.commit()
    await db.refresh(msg)
    resp = await _channels_mod()._build_single_message(msg, user, user.id, db)
    from app.api.ws import broadcast_channel_message
    await broadcast_channel_message(slug, resp, user.id, visible_only_to_user_id=user.id)
    return resp


async def try_bot_dispatch(slug, channel, user, text: str, reply_to_id, db):
    """Check if text is a bot command; if so, dispatch and return response, else None."""
    from app.services import (
        video_service, rag_service, arxiv_service,
        github_service, code_service, book_service,
    )
    parsers = [
        (video_service.parse_video_command, "@video", _process_video_bot),
        (rag_service.parse_rag_command, "@rag", _process_rag_bot),
        (arxiv_service.parse_arxiv_command, "@arxiv", _process_arxiv_bot),
        (github_service.parse_github_command, "@github", _process_github_bot),
        (code_service.parse_code_command, "@code", _process_code_bot),
        (book_service.parse_book_command, "@book", _process_book_bot),
    ]
    for parse_fn, prefix, process_fn in parsers:
        query = parse_fn(text)
        if query:
            return await _dispatch_bot(
                slug, channel, user, f"{prefix} {query}",
                process_fn(slug, channel.id, query, reply_to_id, user.id),
                reply_to_id, db,
            )
    return None


async def _dispatch_bot(slug, channel, user, cmd_text, coro, reply_to_id, db):
    """Save user command message and schedule a bot background coroutine."""
    resp = await _save_user_command(slug, channel, user, cmd_text, reply_to_id, db)
    asyncio.create_task(coro)
    return resp


async def _insert_bot_message(channel_id, bot_id, bot_name, text, reply_to_id, caller_user_id, db):
    """Insert a private bot text reply row."""
    msg = ChannelMessage(
        channel_id=channel_id, sender_id=bot_id,
        sender_name_override=bot_name, text=text,
        reply_to_id=reply_to_id,
        visible_only_to_user_id=caller_user_id,
    )
    db.add(msg)
    await db.commit()
    await db.refresh(msg)
    return msg


async def _insert_bot_file_message(channel_id, bot_id, bot_name, s3_key, filename, size, ct, reply_to_id, caller_user_id, db):
    """Insert a private bot file reply row."""
    msg = ChannelMessage(
        channel_id=channel_id, sender_id=bot_id,
        sender_name_override=bot_name,
        file_url=s3_key, file_name=filename, file_size=size,
        file_content_type=ct, reply_to_id=reply_to_id,
        visible_only_to_user_id=caller_user_id,
    )
    db.add(msg)
    await db.commit()
    await db.refresh(msg)
    return msg


async def _broadcast_bot_msg(slug, msg, bot_id, caller_user_id, db):
    """Deliver a bot reply via WS to the caller only."""
    from app.api.ws import broadcast_channel_message
    resp = await _channels_mod()._build_single_message(msg, None, caller_user_id, db)
    await broadcast_channel_message(
        slug, resp, bot_id, visible_only_to_user_id=caller_user_id,
    )


async def _process_video_bot(slug, channel_id, url, reply_to_id, caller_user_id):
    """Background task: download video and post as bot message."""
    from app.database import async_session
    from app.services import video_service
    try:
        content, filename, ct = await video_service.download_video(url)
    except Exception:
        logger.exception("VideoBot download failed for %s", url)
        return
    s3_prefix = f"channel-files/{slug}"
    try:
        s3_key, _ = await _channels_mod()._upload_to_s3(content, filename, ct, s3_prefix, "text")
    except Exception:
        logger.exception("VideoBot S3 upload failed")
        return
    async with async_session() as db:
        msg = await _insert_bot_file_message(
            channel_id, "bot:video", "VideoBot",
            s3_key, filename, len(content), ct, reply_to_id, caller_user_id, db,
        )
        await _broadcast_bot_msg(slug, msg, "bot:video", caller_user_id, db)


async def _run_text_bot(slug, channel_id, bot_id, bot_name, reply_to_id, caller_user_id, svc_coro, fallback):
    """Await service coroutine, then post text result (or fallback) as a private bot reply."""
    from app.database import async_session
    try:
        answer = await svc_coro
    except Exception:
        logger.exception("%s failed", bot_name)
        answer = fallback
    async with async_session() as db:
        msg = await _insert_bot_message(
            channel_id, bot_id, bot_name, answer, reply_to_id, caller_user_id, db,
        )
        await _broadcast_bot_msg(slug, msg, bot_id, caller_user_id, db)


async def _process_rag_bot(slug, channel_id, question, reply_to_id, caller_user_id):
    from app.services import rag_service
    await _run_text_bot(
        slug, channel_id, "bot:rag", "RAG-бот", reply_to_id, caller_user_id,
        rag_service.query_rag(slug, question),
        "Не удалось получить ответ из базы знаний канала.",
    )


async def _process_arxiv_bot(slug, channel_id, query, reply_to_id, caller_user_id):
    from app.services import arxiv_service
    await _run_text_bot(
        slug, channel_id, "bot:arxiv", "arXiv-бот", reply_to_id, caller_user_id,
        arxiv_service.search_arxiv(query),
        "Не удалось выполнить поиск на arXiv.",
    )


async def _process_github_bot(slug, channel_id, query, reply_to_id, caller_user_id):
    from app.services import github_service
    await _run_text_bot(
        slug, channel_id, "bot:github", "GitHub-бот", reply_to_id, caller_user_id,
        github_service.fetch_repo(query),
        "Не удалось получить данные с GitHub.",
    )


async def _process_code_bot(slug, channel_id, query, reply_to_id, caller_user_id):
    from app.services import code_service
    await _run_text_bot(
        slug, channel_id, "bot:code", "Code-бот", reply_to_id, caller_user_id,
        code_service.explain_code(query),
        "Не удалось получить объяснение.",
    )


async def _process_book_bot(slug, channel_id, query, reply_to_id, caller_user_id):
    """Background task: find PDF book in S3 and post it as a private bot reply."""
    from app.database import async_session
    from app.services import book_service
    try:
        result = await book_service.find_book(query)
    except Exception:
        logger.exception("BookBot failed for query %s", query)
        result = None
    async with async_session() as db:
        if result is None:
            msg = await _insert_bot_message(
                channel_id, "bot:book", "Book-бот",
                f'\U0001f4da Книга по запросу «{query}» не найдена в библиотеке.',
                reply_to_id, caller_user_id, db,
            )
        else:
            s3_key, filename, size = result
            msg = await _insert_bot_file_message(
                channel_id, "bot:book", "Book-бот",
                s3_key, filename, size, "application/pdf", reply_to_id, caller_user_id, db,
            )
        await _broadcast_bot_msg(slug, msg, "bot:book", caller_user_id, db)
