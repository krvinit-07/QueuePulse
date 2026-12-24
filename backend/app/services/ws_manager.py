from collections import defaultdict
from fastapi import WebSocket


class QueueWebSocketManager:
    """Manage active WebSocket subscribers per service center."""

    def __init__(self) -> None:
        self._connections: dict[int, set[WebSocket]] = defaultdict(set)

    async def connect(self, center_id: int, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections[center_id].add(websocket)

    def disconnect(self, center_id: int, websocket: WebSocket) -> None:
        self._connections[center_id].discard(websocket)
        if not self._connections[center_id]:
            self._connections.pop(center_id, None)

    async def broadcast(self, center_id: int, payload: dict) -> None:
        stale: list[WebSocket] = []
        for ws in list(self._connections.get(center_id, ())):
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect(center_id, ws)


ws_manager = QueueWebSocketManager()
