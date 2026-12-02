"""Trung tâm thời gian thực: một WebSocket cho mỗi người dùng (thông báo, chat, vị trí chuyến đi)."""
import asyncio
import logging
from typing import Dict, Optional, Set

from fastapi import WebSocket

log = logging.getLogger("realtime")


class ConnectionHub:
    def __init__(self) -> None:
        self.loop: Optional[asyncio.AbstractEventLoop] = None
        self.connections: Dict[int, Set[WebSocket]] = {}

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self.loop = loop

    async def register(self, user_id: int, ws: WebSocket) -> None:
        self.connections.setdefault(user_id, set()).add(ws)

    def unregister(self, user_id: int, ws: WebSocket) -> None:
        conns = self.connections.get(user_id)
        if conns:
            conns.discard(ws)
            if not conns:
                self.connections.pop(user_id, None)

    def is_online(self, user_id: int) -> bool:
        return bool(self.connections.get(user_id))

    async def _send(self, user_id: int, event: dict) -> None:
        for ws in list(self.connections.get(user_id, ())):
            try:
                await ws.send_json(event)
            except Exception:
                self.unregister(user_id, ws)

    def publish(self, user_id: int, event: dict) -> None:
        """An toàn khi gọi từ luồng đồng bộ (endpoint `def`) lẫn từ coroutine."""
        if self.loop is None or not self.connections.get(user_id):
            return
        try:
            asyncio.run_coroutine_threadsafe(self._send(user_id, event), self.loop)
        except Exception as exc:
            log.warning("publish lỗi: %s", exc)

    def publish_many(self, user_ids, event: dict) -> None:
        for uid in set(user_ids):
            self.publish(uid, event)

    async def _close_all(self, user_id: int, reason: str) -> None:
        for ws in list(self.connections.get(user_id, ())):
            try:
                await ws.send_json({"type": "account_locked", "reason": reason})
                await ws.close(code=4003)
            except Exception:
                pass
            finally:
                self.unregister(user_id, ws)

    def disconnect_user(self, user_id: int, reason: str = "Tài khoản đã bị khóa") -> None:
        """Chủ động ngắt toàn bộ kết nối WebSocket của người dùng bị khóa tài khoản."""
        if self.loop is None or not self.connections.get(user_id):
            return
        try:
            asyncio.run_coroutine_threadsafe(self._close_all(user_id, reason), self.loop)
        except Exception as exc:
            log.warning("disconnect_user lỗi: %s", exc)


hub = ConnectionHub()
