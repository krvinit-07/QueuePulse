from datetime import date, datetime, timezone
import math
from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Counter, CounterStatus, QueueToken, ServiceCenter, TokenStatus, User, UserRole
from app.schemas import QueueSummaryOut, QueueTokenOut


def today_utc() -> date:
    return datetime.now(timezone.utc).date()


def _open_counter_count(db: Session, center_id: int) -> int:
    count = db.scalar(
        select(func.count(Counter.id)).where(
            Counter.service_center_id == center_id,
            Counter.status == CounterStatus.OPEN.value,
        )
    )
    return int(count or 0)


def enrich_token(db: Session, token: QueueToken, center: ServiceCenter | None = None) -> QueueTokenOut:
    if center is None:
        center = db.get(ServiceCenter, token.service_center_id)

    position_ahead: int | None = None
    estimated_wait_minutes: int | None = None

    if token.status == TokenStatus.WAITING.value:
        ahead = db.scalar(
            select(func.count(QueueToken.id)).where(
                QueueToken.service_center_id == token.service_center_id,
                QueueToken.queue_date == token.queue_date,
                QueueToken.status == TokenStatus.WAITING.value,
                QueueToken.token_number < token.token_number,
            )
        )
        position_ahead = int(ahead or 0)
        open_counters = max(_open_counter_count(db, token.service_center_id), 1)
        avg_mins = center.avg_service_minutes if center else 5
        estimated_wait_minutes = math.ceil(((position_ahead + 1) * avg_mins) / open_counters)
    elif token.status == TokenStatus.SERVING.value:
        position_ahead = 0
        estimated_wait_minutes = 0

    base = QueueTokenOut.model_validate(token)
    base.position_ahead = position_ahead
    base.estimated_wait_minutes = estimated_wait_minutes
    return base


def book_token(db: Session, center_id: int, user: User, notes: str | None = None) -> QueueToken:
    center = db.get(ServiceCenter, center_id)
    if center is None or not center.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Service center not found")

    queue_day = today_utc()
    existing_active = db.scalar(
        select(QueueToken).where(
            QueueToken.service_center_id == center_id,
            QueueToken.user_id == user.id,
            QueueToken.queue_date == queue_day,
            QueueToken.status.in_([TokenStatus.WAITING.value, TokenStatus.SERVING.value]),
        )
    )
    if existing_active is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"You already hold active token #{existing_active.token_number} at this center",
        )

    for _ in range(3):
        max_num = db.scalar(
            select(func.coalesce(func.max(QueueToken.token_number), 0)).where(
                QueueToken.service_center_id == center_id,
                QueueToken.queue_date == queue_day,
            )
        )
        token = QueueToken(
            service_center_id=center_id,
            user_id=user.id,
            token_number=int(max_num or 0) + 1,
            queue_date=queue_day,
            status=TokenStatus.WAITING.value,
            notes=notes,
        )
        db.add(token)
        try:
            db.commit()
            db.refresh(token)
            return token
        except IntegrityError:
            db.rollback()

    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail="Queue is busy, please retry booking your token",
    )


def call_next_token(db: Session, counter_id: int) -> QueueToken:
    counter = db.get(Counter, counter_id)
    if counter is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Counter not found")
    if counter.status != CounterStatus.OPEN.value:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Counter is not open")

    queue_day = today_utc()
    currently_serving = db.scalar(
        select(QueueToken).where(
            QueueToken.counter_id == counter.id,
            QueueToken.queue_date == queue_day,
            QueueToken.status == TokenStatus.SERVING.value,
        )
    )
    if currently_serving is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Counter is already serving token #{currently_serving.token_number}; complete it first",
        )

    next_token = db.scalar(
        select(QueueToken)
        .where(
            QueueToken.service_center_id == counter.service_center_id,
            QueueToken.queue_date == queue_day,
            QueueToken.status == TokenStatus.WAITING.value,
        )
        .order_by(QueueToken.token_number.asc())
        .limit(1)
    )
    if next_token is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No waiting tokens in queue")

    next_token.counter_id = counter.id
    next_token.status = TokenStatus.SERVING.value
    next_token.called_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(next_token)
    return next_token


def update_token_status(db: Session, token_id: int, new_status: TokenStatus) -> QueueToken:
    if new_status not in {TokenStatus.COMPLETED, TokenStatus.NO_SHOW}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Staff status transition must be 'completed' or 'no_show'",
        )

    token = db.get(QueueToken, token_id)
    if token is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Token not found")
    if token.status not in {TokenStatus.WAITING.value, TokenStatus.SERVING.value}:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"Token is already {token.status}")

    token.status = new_status.value
    token.completed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(token)
    return token


def cancel_token(db: Session, token_id: int, actor: User) -> QueueToken:
    token = db.get(QueueToken, token_id)
    if token is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Token not found")

    is_staff = actor.role in {UserRole.STAFF.value, UserRole.ADMIN.value}
    if token.user_id != actor.id and not is_staff:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot cancel another user's token")

    if token.status != TokenStatus.WAITING.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Only waiting tokens can be cancelled (current status: {token.status})",
        )

    token.status = TokenStatus.CANCELLED.value
    token.completed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(token)
    return token


def get_center_queue_summary(db: Session, center_id: int) -> QueueSummaryOut:
    center = db.get(ServiceCenter, center_id)
    if center is None or not center.is_active:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Service center not found")

    queue_day = today_utc()
    tokens = db.scalars(
        select(QueueToken)
        .where(
            QueueToken.service_center_id == center_id,
            QueueToken.queue_date == queue_day,
            QueueToken.status.in_([TokenStatus.SERVING.value, TokenStatus.WAITING.value]),
        )
        .order_by(QueueToken.token_number.asc())
    ).all()

    serving = [enrich_token(db, t, center) for t in tokens if t.status == TokenStatus.SERVING.value]
    waiting = [enrich_token(db, t, center) for t in tokens if t.status == TokenStatus.WAITING.value]

    return QueueSummaryOut(
        service_center=center,
        queue_date=queue_day,
        open_counters=_open_counter_count(db, center_id),
        waiting_count=len(waiting),
        serving_tokens=serving,
        waiting_tokens=waiting,
    )
