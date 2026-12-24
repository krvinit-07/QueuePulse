from datetime import date, datetime
from pydantic import BaseModel, ConfigDict, Field

from app.models import CounterStatus, TokenStatus, UserRole

EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class UserRegister(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(pattern=EMAIL_PATTERN, max_length=255)
    password: str = Field(min_length=6, max_length=128)
    role: UserRole = UserRole.USER


class UserLogin(BaseModel):
    email: str = Field(pattern=EMAIL_PATTERN)
    password: str = Field(min_length=1)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str
    role: str
    created_at: datetime


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class ServiceCenterCreate(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    category: str = Field(min_length=2, max_length=80)
    location: str = Field(min_length=2, max_length=200)
    avg_service_minutes: int = Field(default=5, ge=1, le=180)


class ServiceCenterOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    category: str
    location: str
    avg_service_minutes: int
    is_active: bool
    created_at: datetime


class CounterCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    staff_id: int | None = None


class CounterStatusUpdate(BaseModel):
    status: CounterStatus


class CounterOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    service_center_id: int
    name: str
    staff_id: int | None
    status: str


class TokenBookRequest(BaseModel):
    notes: str | None = Field(default=None, max_length=255)


class TokenStatusUpdate(BaseModel):
    status: TokenStatus


class QueueTokenOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    service_center_id: int
    user_id: int
    counter_id: int | None
    token_number: int
    queue_date: date
    status: str
    notes: str | None
    created_at: datetime
    called_at: datetime | None
    completed_at: datetime | None
    position_ahead: int | None = None
    estimated_wait_minutes: int | None = None


class QueueSummaryOut(BaseModel):
    service_center: ServiceCenterOut
    queue_date: date
    open_counters: int
    waiting_count: int
    serving_tokens: list[QueueTokenOut]
    waiting_tokens: list[QueueTokenOut]


class AppointmentSlotCreate(BaseModel):
    slot_date: date
    start_time: str = Field(pattern=r"^\d{2}:\d{2}$")
    end_time: str = Field(pattern=r"^\d{2}:\d{2}$")


class AppointmentSlotOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    service_center_id: int
    slot_date: date
    start_time: str
    end_time: str
    status: str
    booked_by_user_id: int | None
    token_id: int | None
    version: int

