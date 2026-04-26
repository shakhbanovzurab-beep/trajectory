"""WebSocket-эндпоинт `/ws`.

Авторизация: первое сообщение должно быть JSON `{"type": "auth", "token": "..."}`.
Если токен валиден — соединение регистрируется в ConnectionManager.
Дальше клиент только слушает (мы шлём события из сервисов).
"""

from __future__ import annotations

import asyncio
import json
import logging

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.services.jwt_service import decode_access_token
from app.services.realtime import manager

logger = logging.getLogger(__name__)

router = APIRouter(tags=["ws"])

_AUTH_TIMEOUT_SEC = 10


@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket) -> None:
    user_id = await _authenticate(websocket)
    if user_id is None:
        return
    await manager.connect(user_id, websocket)
    try:
        await websocket.send_text(json.dumps({"type": "ready"}))
        while True:
            # Принимаем но игнорируем — апстрим только серверный.
            await websocket.receive_text()
    except WebSocketDisconnect:
        return
    except Exception as exc:  # noqa: BLE001
        logger.debug("WS error for user %s: %s", user_id, exc)
    finally:
        await manager.disconnect(user_id, websocket)


async def _authenticate(websocket: WebSocket) -> int | None:
    await websocket.accept()
    try:
        raw = await asyncio.wait_for(websocket.receive_text(), timeout=_AUTH_TIMEOUT_SEC)
    except (TimeoutError, WebSocketDisconnect):
        await _close(websocket, code=4401)
        return None
    try:
        message = json.loads(raw)
    except (ValueError, TypeError):
        await _close(websocket, code=4400)
        return None
    if message.get("type") != "auth":
        await _close(websocket, code=4400)
        return None
    payload = decode_access_token(message.get("token", ""))
    if payload is None:
        await _close(websocket, code=4401)
        return None
    return int(payload["sub"])


async def _close(websocket: WebSocket, code: int) -> None:
    try:
        await websocket.close(code=code)
    except Exception:  # noqa: BLE001
        return
