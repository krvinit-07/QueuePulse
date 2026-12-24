from datetime import date, datetime, timezone
from enum import Enum
from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class UserRole(str, Enum):
    USER = "user"
    STAFF = "staff"
    ADMIN = "admin"


class CounterStatus(str, Enum):
    OPEN = "open"
    PAUSED = "paused"
    CLOSED = "closed"


class TokenStatus(str, Enum):
    WAITING = "waiting"
    SERVING = "serving"
    COMPLETED = "completed"
    CANCELLED = "cancelled"
    NO_SHOW = "no_show"


class SlotStatus(str, Enum):
    AVAILABLE = "available"
    BOOKED = "booked"
    CHECKED_IN = "checked_in"
    CANCELLED = "cancelled"


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(20), default=UserRole.USER.value, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    tokens: Mapped[list["QueueToken"]] = relationship("QueueToken", back_populates="user")


class ServiceCenter(Base):
    __tablename__ = "service_centers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    category: Mapped[str] = mapped_column(String(80), nullable=False)
    location: Mapped[str] = mapped_column(String(200), nullable=False)
    avg_service_minutes: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    counters: Mapped[list["Counter"]] = relationship("Counter", back_populates="service_center", cascade="all, delete-orphan")
    tokens: Mapped[list["QueueToken"]] = relationship("QueueToken", back_populates="service_center", cascade="all, delete-orphan")


class Counter(Base):
    __tablename__ = "counters"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    service_center_id: Mapped[int] = mapped_column(ForeignKey("service_centers.id"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    staff_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default=CounterStatus.OPEN.value, nullable=False)

    service_center: Mapped["ServiceCenter"] = relationship("ServiceCenter", back_populates="counters")
    tokens: Mapped[list["QueueToken"]] = relationship("QueueToken", back_populates="counter")


class QueueToken(Base):
    __tablename__ = "queue_tokens"
    __table_args__ = (
        UniqueConstraint("service_center_id", "queue_date", "token_number", name="uq_center_date_token"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    service_center_id: Mapped[int] = mapped_column(ForeignKey("service_centers.id"), nullable=False, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False, index=True)
    counter_id: Mapped[int | None] = mapped_column(ForeignKey("counters.id"), nullable=True)
    token_number: Mapped[int] = mapped_column(Integer, nullable=False)
    queue_date: Mapped[date] = mapped_column(Date, default=lambda: datetime.now(timezone.utc).date(), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(20), default=TokenStatus.WAITING.value, nullable=False, index=True)
    notes: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    called_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    service_center: Mapped["ServiceCenter"] = relationship("ServiceCenter", back_populates="tokens")
    user: Mapped["User"] = relationship("User", back_populates="tokens")
    counter: Mapped["Counter | None"] = relationship("Counter", back_populates="tokens")


class AppointmentSlot(Base):
    __tablename__ = "appointment_slots"
    __table_args__ = (
        UniqueConstraint("service_center_id", "slot_date", "start_time", name="uq_center_slot_time"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    service_center_id: Mapped[int] = mapped_column(ForeignKey("service_centers.id"), nullable=False, index=True)
    slot_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    start_time: Mapped[str] = mapped_column(String(10), nullable=False)
    end_time: Mapped[str] = mapped_column(String(10), nullable=False)
    status: Mapped[str] = mapped_column(String(20), default=SlotStatus.AVAILABLE.value, nullable=False, index=True)
    booked_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    token_id: Mapped[int | None] = mapped_column(ForeignKey("queue_tokens.id"), nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
