"""WebSocket real-time доставка через Redis pub/sub.

Архитектура (адаптация Datrix `api/ws.py`):
- Один общий канал Redis `ws:broadcast` — все воркеры подписываются.
- ConnectionManager хранит активные WS-соединения по `user_id` ЛОКАЛЬНО
  на каждом воркере. Чтобы доставить сообщение пользователю, чьё
  WS-соединение висит на другом воркере, мы публикуем JSON в Redis,
  все воркеры читают, и тот, у кого есть локальная подписка, шлёт.
- Если Redis недоступен (dev без него), broadcast деградирует до
  локальной доставки в рамках одного процесса.
"""

from __future__ import annotations

import asyncio
import json
import logging
from collections import defaultdict
from collections.abc import Iterable
from typing import Any

import redis.asyncio as redis
from fastapi import WebSocket

from app.config import get_settings

logger = logging.getLogger(__name__)

_BROADCAST_CHANNEL = "ws:broadcast"


class ConnectionManager:
    def __init__(self) -> None:
        self._sockets: dict[int, set[WebSocket]] = defaultdict(set)
        self._lock = asyncio.Lock()
        self._redis: redis.Redis | None = None
        self._pubsub_task: asyncio.Task | None = None

    async def connect(self, user_id: int, websocket: WebSocket) -> None:
        async with self._lock:
            self._sockets[user_id].add(websocket)

    async def disconnect(self, user_id: int, websocket: WebSocket) -> None:
        async with self._lock:
            sockets = self._sockets.get(user_id)
            if sockets:
                sockets.discard(websocket)
                if not sockets:
                    self._sockets.pop(user_id, None)

    async def _send_locally(self, user_id: int, payload: dict[str, Any]) -> None:
        sockets = list(self._sockets.get(user_id, ()))
        if not sockets:
            return
        message = json.dumps(payload, ensure_ascii=False, default=str)
        dead: list[WebSocket] = []
        for ws in sockets:
            try:
                await ws.send_text(message)
            except Exception:  # noqa: BLE001
                dead.append(ws)
        for ws in dead:
            await self.disconnect(user_id, ws)

    async def publish(self, user_ids: Iterable[int], payload: dict[str, Any]) -> None:
        envelope = {"recipients": list({int(uid) for uid in user_ids}), "payload": payload}
        published = await self._publish_redis(envelope)
        if not published:
            for uid in envelope["recipients"]:
                await self._send_locally(uid, payload)

    async def _publish_redis(self, envelope: dict[str, Any]) -> bool:
        client = await self._get_redis()
        if client is None:
            return False
        try:
            await client.publish(_BROADCAST_CHANNEL, json.dumps(envelope, default=str))
            return True
        except Exception as exc:  # noqa: BLE001
            logger.warning("Redis publish failed: %s", exc)
            return False

    async def _get_redis(self) -> redis.Redis | None:
        if self._redis is not None:
            return self._redis
        settings = get_settings()
        try:
            self._redis = redis.from_url(settings.redis_url, decode_responses=True)
            await self._redis.ping()
            return self._redis
        except Exception as exc:  # noqa: BLE001
            logger.warning("Redis недоступен (%s) — fallback на local broadcast", exc)
            self._redis = None
            return None

    async def start_subscriber(self) -> None:
        if self._pubsub_task is not None:
            return
        self._pubsub_task = asyncio.create_task(self._subscriber_loop())

    async def stop_subscriber(self) -> None:
        if self._pubsub_task is not None:
            self._pubsub_task.cancel()
            self._pubsub_task = None

    async def _subscriber_loop(self) -> None:
        while True:
            try:
                client = await self._get_redis()
                if client is None:
                    await asyncio.sleep(2)
                    continue
                pubsub = client.pubsub()
                await pubsub.subscribe(_BROADCAST_CHANNEL)
                async for message in pubsub.listen():
                    if message.get("type") != "message":
                        continue
                    try:
                        envelope = json.loads(message["data"])
                    except (ValueError, TypeError):
                        continue
                    payload = envelope.get("payload", {})
                    for uid in envelope.get("recipients", []):
                        await self._send_locally(int(uid), payload)
            except asyncio.CancelledError:
                return
            except Exception as exc:  # noqa: BLE001
                logger.warning("Subscriber loop error: %s — restart", exc)
                await asyncio.sleep(2)


manager = ConnectionManager()


async def broadcast(user_ids: Iterable[int], payload: dict[str, Any]) -> None:
    """Публичная точка для сервисов: «доставь это пользователям»."""
    await manager.publish(user_ids, payload)
