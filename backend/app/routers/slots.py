from datetime import date
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AppointmentSlot, ServiceCenter, SlotStatus, User, UserRole
from app.schemas import AppointmentSlotCreate, AppointmentSlotOut, QueueTokenOut
from app.security import get_current_user, require_roles
from app.services.queue_service import book_token, enrich_token
from app.services.ws_manager import ws_manager

router = APIRouter(tags=["Appointment Slots"])


@router.get("/api/v1/centers/{center_id}/slots", response_model=list[AppointmentSlotOut])
def list_slots(
    center_id: int,
    slot_date: date | None = None,
    db: Session = Depends(get_db),
) -> list[AppointmentSlot]:
    if db.get(ServiceCenter, center_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Service center not found")
    stmt = select(AppointmentSlot).where(AppointmentSlot.service_center_id == center_id)
    if slot_date is not None:
        stmt = stmt.where(AppointmentSlot.slot_date == slot_date)
    return list(db.scalars(stmt.order_by(AppointmentSlot.slot_date.asc(), AppointmentSlot.start_time.asc())).all())


@router.post(
    "/api/v1/centers/{center_id}/slots",
    response_model=AppointmentSlotOut,
    status_code=status.HTTP_201_CREATED,
)
def create_slot(
    center_id: int,
    payload: AppointmentSlotCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.STAFF, UserRole.ADMIN)),
) -> AppointmentSlot:
    if db.get(ServiceCenter, center_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Service center not found")
    if payload.end_time <= payload.start_time:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="end_time must be after start_time")

    slot = AppointmentSlot(
        service_center_id=center_id,
        slot_date=payload.slot_date,
        start_time=payload.start_time,
        end_time=payload.end_time,
    )
    db.add(slot)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Slot already exists for that time") from exc
    db.refresh(slot)
    return slot


@router.post("/api/v1/slots/{slot_id}/book", response_model=AppointmentSlotOut)
async def book_slot_atomically(
    slot_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> AppointmentSlot:
    """
    Atomically claim an available slot using a conditional UPDATE.
    Prevents two concurrent patients from booking the same clinic slot.
    """
    slot = db.get(AppointmentSlot, slot_id)
    if slot is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Appointment slot not found")

    result = db.execute(
        update(AppointmentSlot)
        .where(
            AppointmentSlot.id == slot_id,
            AppointmentSlot.status == SlotStatus.AVAILABLE.value,
        )
        .values(
            status=SlotStatus.BOOKED.value,
            booked_by_user_id=current_user.id,
            version=AppointmentSlot.version + 1,
        )
    )
    db.commit()
    if result.rowcount == 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This appointment slot has already been booked",
        )

    db.refresh(slot)
    await ws_manager.broadcast(
        slot.service_center_id,
        {"event": "slot_booked", "center_id": slot.service_center_id, "slot_id": slot.id},
    )
    return slot


@router.post("/api/v1/slots/{slot_id}/check-in", response_model=QueueTokenOut)
async def check_in_slot(
    slot_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.STAFF, UserRole.ADMIN)),
) -> QueueTokenOut:
    slot = db.get(AppointmentSlot, slot_id)
    if slot is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Appointment slot not found")
    if slot.status != SlotStatus.BOOKED.value or slot.booked_by_user_id is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Only booked slots can be checked in")

    patient = db.get(User, slot.booked_by_user_id)
    if patient is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booked patient not found")

    token = book_token(db, slot.service_center_id, patient, notes=f"Slot {slot.start_time}-{slot.end_time}")
    slot.status = SlotStatus.CHECKED_IN.value
    slot.token_id = token.id
    slot.version += 1
    db.commit()

    await ws_manager.broadcast(
        slot.service_center_id,
        {
            "event": "slot_checked_in",
            "center_id": slot.service_center_id,
            "slot_id": slot.id,
            "token_number": token.token_number,
        },
    )
    return enrich_token(db, token)
