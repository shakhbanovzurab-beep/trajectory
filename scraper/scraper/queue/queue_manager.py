"""Queue facade over Redis Streams + consumer groups."""

from __future__ import annotations

from dataclasses import dataclass

import redis.asyncio as redis

from scraper.config import QueueSettings, load_settings
from scraper.enums import TaskKind
from scraper.exceptions import QueueError
from scraper.logging_setup import get_logger
from scraper.models.task import TaskPayload

logger = get_logger(__name__)

_STREAM_PREFIX = "scraper:q:"
_DLQ_STREAM = "scraper:q:dlq"


def stream_for(kind: TaskKind) -> str:
    """Redis stream name for a given task kind."""
    return f"{_STREAM_PREFIX}{kind.value}"


@dataclass(slots=True)
class StreamMessage:
    """One message consumed from a stream — message id is needed to ACK."""

    msg_id: str
    payload: TaskPayload
    stream: str


class QueueManager:
    """At-least-once enqueue/consume on Redis Streams with built-in DLQ + reclaim."""

    def __init__(self, client: redis.Redis) -> None:
        self._client = client
        self._cfg: QueueSettings = load_settings().queue

    async def ensure_groups(self) -> None:
        """Create the consumer group on every stream — idempotent."""
        for kind in TaskKind:
            await self._create_group(stream_for(kind))

    async def enqueue(self, payload: TaskPayload) -> str:
        """Add ``payload`` to its stage's stream. Returns the new message id."""
        stream = stream_for(payload.kind)
        try:
            msg_id = await self._client.xadd(stream, {b"p": payload.model_dump_json().encode("utf-8")})
        except redis.RedisError as exc:
            raise QueueError(f"xadd {stream}: {exc}") from exc
        return msg_id.decode() if isinstance(msg_id, bytes) else str(msg_id)

    async def consume(
        self, kind: TaskKind, *, consumer: str
    ) -> StreamMessage | None:
        """Block up to ``block_ms`` for one message on ``kind``'s stream."""
        stream = stream_for(kind)
        try:
            result = await self._client.xreadgroup(
                groupname=self._cfg.consumer_group,
                consumername=consumer,
                streams={stream: ">"},
                count=1,
                block=self._cfg.block_ms,
            )
        except redis.RedisError as exc:
            raise QueueError(f"xreadgroup {stream}: {exc}") from exc
        return _first_message(result, stream)

    async def ack(self, message: StreamMessage) -> None:
        """Acknowledge a successfully processed message."""
        try:
            await self._client.xack(message.stream, self._cfg.consumer_group, message.msg_id)
            await self._client.xdel(message.stream, message.msg_id)
        except redis.RedisError as exc:
            raise QueueError(f"xack {message.stream}: {exc}") from exc

    async def nack_to_dlq(self, message: StreamMessage, error: str) -> None:
        """Drop a poison message into the DLQ and ACK it on the original stream."""
        body = {b"p": message.payload.model_dump_json().encode("utf-8"), b"err": error.encode("utf-8")}
        try:
            await self._client.xadd(_DLQ_STREAM, body)
            await self._client.xack(message.stream, self._cfg.consumer_group, message.msg_id)
            await self._client.xdel(message.stream, message.msg_id)
        except redis.RedisError as exc:
            raise QueueError(f"dlq move: {exc}") from exc

    async def reclaim_stale(self, kind: TaskKind, *, consumer: str) -> list[StreamMessage]:
        """Reclaim messages idle longer than ``reclaim_idle_ms`` — crash recovery."""
        stream = stream_for(kind)
        try:
            response = await self._client.xautoclaim(
                name=stream,
                groupname=self._cfg.consumer_group,
                consumername=consumer,
                min_idle_time=self._cfg.reclaim_idle_ms,
                count=64,
            )
        except redis.RedisError as exc:
            raise QueueError(f"xautoclaim {stream}: {exc}") from exc
        return _parse_autoclaim(response, stream)

    async def depth(self, kind: TaskKind) -> int:
        """Approximate queue depth — used by the Prometheus exporter."""
        try:
            return int(await self._client.xlen(stream_for(kind)))
        except redis.RedisError:
            return 0

    async def _create_group(self, stream: str) -> None:
        try:
            await self._client.xgroup_create(stream, self._cfg.consumer_group, id="0", mkstream=True)
        except redis.ResponseError as exc:
            if "BUSYGROUP" not in str(exc):
                raise QueueError(f"xgroup_create {stream}: {exc}") from exc


def _first_message(response: object, stream: str) -> StreamMessage | None:
    """Decode the first message from an ``XREADGROUP`` response, or ``None`` when empty."""
    if not response:
        return None
    # response: [[stream_name, [(msg_id, {b'p': b'...'}), ...]]]
    entries = response[0][1]  # type: ignore[index]
    if not entries:
        return None
    msg_id, fields = entries[0]
    return _decode(msg_id, fields, stream)


def _parse_autoclaim(response: object, stream: str) -> list[StreamMessage]:
    """Decode the message list returned by ``XAUTOCLAIM``."""
    if not response:
        return []
    # response: (cursor, [(msg_id, fields), ...], [deleted_ids])
    _, entries, _ = response  # type: ignore[misc]
    return [_decode(msg_id, fields, stream) for msg_id, fields in entries]


def _decode(msg_id: bytes | str, fields: dict, stream: str) -> StreamMessage:
    payload_bytes = fields.get(b"p") or fields.get("p")
    if not payload_bytes:
        raise QueueError(f"empty payload in {stream}")
    return StreamMessage(
        msg_id=msg_id.decode() if isinstance(msg_id, bytes) else str(msg_id),
        payload=TaskPayload.model_validate_json(payload_bytes),
        stream=stream,
    )
