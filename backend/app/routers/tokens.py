from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import QueueToken, User, UserRole
from app.schemas import QueueTokenOut, TokenBookRequest, TokenStatusUpdate
from app.security import get_current_user, require_roles
from app.services.queue_service import (
    book_token,
    call_next_token,
    cancel_token,
    enrich_token,
    update_token_status,
)
from app.services.ws_manager import ws_manager

router = APIRouter(tags=["Queue Tokens & Live Updates"])


@router.post("/api/v1/centers/{center_id}/tokens", response_model=QueueTokenOut, status_code=status.HTTP_201_CREATED)
async def book_queue_token(
    center_id: int,
    payload: TokenBookRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> QueueTokenOut:
    notes = payload.notes if payload else None
    token = book_token(db, center_id, current_user, notes=notes)
    enriched = enrich_token(db, token)
    await ws_manager.broadcast(
        center_id,
        {"event": "token_booked", "center_id": center_id, "token_id": token.id, "token_number": token.token_number},
    )
    return enriched


@router.get("/api/v1/tokens/me", response_model=list[QueueTokenOut])
def my_tokens(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[QueueTokenOut]:
    tokens = db.scalars(
        select(QueueToken).where(QueueToken.user_id == current_user.id).order_by(QueueToken.created_at.desc())
    ).all()
    return [enrich_token(db, t) for t in tokens]


@router.post("/api/v1/tokens/{token_id}/cancel", response_model=QueueTokenOut)
async def cancel_queue_token(
    token_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> QueueTokenOut:
    token = cancel_token(db, token_id, current_user)
    await ws_manager.broadcast(
        token.service_center_id,
        {
            "event": "token_cancelled",
            "center_id": token.service_center_id,
            "token_id": token.id,
            "token_number": token.token_number,
        },
    )
    return enrich_token(db, token)


@router.post("/api/v1/counters/{counter_id}/call-next", response_model=QueueTokenOut)
async def call_next(
    counter_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.STAFF, UserRole.ADMIN)),
) -> QueueTokenOut:
    token = call_next_token(db, counter_id)
    await ws_manager.broadcast(
        token.service_center_id,
        {
            "event": "token_called",
            "center_id": token.service_center_id,
            "counter_id": counter_id,
            "token_id": token.id,
            "token_number": token.token_number,
        },
    )
    return enrich_token(db, token)


@router.patch("/api/v1/tokens/{token_id}/status", response_model=QueueTokenOut)
async def set_token_status(
    token_id: int,
    payload: TokenStatusUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.STAFF, UserRole.ADMIN)),
) -> QueueTokenOut:
    token = update_token_status(db, token_id, payload.status)
    await ws_manager.broadcast(
        token.service_center_id,
        {
            "event": f"token_{token.status}",
            "center_id": token.service_center_id,
            "token_id": token.id,
            "token_number": token.token_number,
        },
    )
    return enrich_token(db, token)


@router.websocket("/ws/centers/{center_id}")
async def center_queue_ws(center_id: int, websocket: WebSocket) -> None:
    await ws_manager.connect(center_id, websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(center_id, websocket)
