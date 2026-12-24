from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Counter, ServiceCenter, User, UserRole
from app.schemas import (
    CounterCreate,
    CounterOut,
    CounterStatusUpdate,
    QueueSummaryOut,
    ServiceCenterCreate,
    ServiceCenterOut,
)
from app.security import require_roles
from app.services.queue_service import get_center_queue_summary

router = APIRouter(prefix="/api/v1/centers", tags=["Service Centers & Counters"])


@router.get("", response_model=list[ServiceCenterOut])
def list_centers(db: Session = Depends(get_db)) -> list[ServiceCenter]:
    return list(
        db.scalars(select(ServiceCenter).where(ServiceCenter.is_active.is_(True)).order_by(ServiceCenter.id.asc())).all()
    )


@router.post("", response_model=ServiceCenterOut, status_code=status.HTTP_201_CREATED)
def create_center(
    payload: ServiceCenterCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STAFF, UserRole.ADMIN)),
) -> ServiceCenter:
    center = ServiceCenter(
        name=payload.name.strip(),
        category=payload.category.strip(),
        location=payload.location.strip(),
        avg_service_minutes=payload.avg_service_minutes,
        created_by_id=current_user.id,
    )
    db.add(center)
    db.commit()
    db.refresh(center)
    return center


@router.get("/{center_id}/counters", response_model=list[CounterOut])
def list_counters(center_id: int, db: Session = Depends(get_db)) -> list[Counter]:
    if db.get(ServiceCenter, center_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Service center not found")
    return list(
        db.scalars(select(Counter).where(Counter.service_center_id == center_id).order_by(Counter.id.asc())).all()
    )


@router.post("/{center_id}/counters", response_model=CounterOut, status_code=status.HTTP_201_CREATED)
def create_counter(
    center_id: int,
    payload: CounterCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.STAFF, UserRole.ADMIN)),
) -> Counter:
    if db.get(ServiceCenter, center_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Service center not found")

    counter = Counter(
        service_center_id=center_id,
        name=payload.name.strip(),
        staff_id=payload.staff_id,
    )
    db.add(counter)
    db.commit()
    db.refresh(counter)
    return counter


@router.patch("/counters/{counter_id}/status", response_model=CounterOut)
def update_counter_status(
    counter_id: int,
    payload: CounterStatusUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.STAFF, UserRole.ADMIN)),
) -> Counter:
    counter = db.get(Counter, counter_id)
    if counter is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Counter not found")
    counter.status = payload.status.value
    db.commit()
    db.refresh(counter)
    return counter


@router.get("/{center_id}/queue", response_model=QueueSummaryOut)
def get_queue(center_id: int, db: Session = Depends(get_db)) -> QueueSummaryOut:
    return get_center_queue_summary(db, center_id)
