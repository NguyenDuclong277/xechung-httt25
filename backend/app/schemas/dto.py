"""Lược đồ dữ liệu (DTO) cho RESTful API. Thời gian vào/ra luôn là ISO 8601 UTC (hậu tố Z)."""
from datetime import datetime, timezone
from typing import Annotated, Any, Dict, List, Optional

from pydantic import BaseModel, BeforeValidator, ConfigDict, EmailStr, Field, PlainSerializer


def _to_naive_utc(v: Any) -> Any:
    if isinstance(v, str):
        v = datetime.fromisoformat(v.replace("Z", "+00:00"))
    if isinstance(v, datetime) and v.tzinfo is not None:
        v = v.astimezone(timezone.utc).replace(tzinfo=None)
    return v


def _serialize_utc(v: datetime) -> str:
    return v.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")


UTCDateTime = Annotated[datetime, BeforeValidator(_to_naive_utc), PlainSerializer(_serialize_utc, return_type=str)]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ==================== USER & AUTH ====================
class UserCreate(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    phone: str = Field(..., min_length=8, max_length=20)
    password: str = Field(..., min_length=6)
    department: Optional[str] = None


class UserUpdate(BaseModel):
    full_name: Optional[str] = Field(None, min_length=2, max_length=100)
    phone: Optional[str] = Field(None, min_length=8, max_length=20)
    department: Optional[str] = None
    avatar_url: Optional[str] = None


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=6)


class UserPublic(ORM):
    """Thông tin công khai (không có email/SĐT)."""
    id: int
    full_name: str
    department: Optional[str] = None
    avatar_url: Optional[str] = None
    rating_avg: float
    rating_count: int
    pax_rating_avg: float
    pax_rating_count: int


class UserContact(UserPublic):
    """Có SĐT: chỉ hiển thị cho bên còn lại của một đặt chỗ đã được xác nhận."""
    phone: Optional[str] = None


class UserOut(UserPublic):
    email: str
    phone: str
    role: str
    driver_status: str = "AVAILABLE"
    is_active: bool
    created_at: UTCDateTime


class DriverStatusUpdate(BaseModel):
    driver_status: str = Field(..., pattern="^(AVAILABLE|BUSY)$")


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ==================== VEHICLE ====================
class VehicleCreate(BaseModel):
    license_plate: str = Field(..., min_length=4, max_length=30)
    brand: str = Field(..., min_length=2, max_length=60)
    model: str = Field(..., min_length=1, max_length=60)
    color: str = Field(..., min_length=2, max_length=40)
    seat_capacity: int = Field(..., ge=2, le=33, description="Tổng số chỗ gồm cả tài xế (chia sẻ tối đa 32 chỗ)")
    year: int = Field(default=2023, ge=1995, le=2035)


class VehicleUpdate(BaseModel):
    brand: Optional[str] = Field(None, min_length=2, max_length=60)
    model: Optional[str] = Field(None, min_length=1, max_length=60)
    color: Optional[str] = Field(None, min_length=2, max_length=40)
    seat_capacity: Optional[int] = Field(None, ge=2, le=33)
    year: Optional[int] = Field(None, ge=1995, le=2035)


class VehicleOut(ORM):
    id: int
    driver_id: int
    license_plate: str
    brand: str
    model: str
    color: str
    seat_capacity: int
    max_shared_seats: int
    year: int
    is_verified: bool


# ==================== ROUTING / GEOCODING ====================
class LatLngIn(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)


class RoutePreviewRequest(BaseModel):
    origin: LatLngIn
    dest: LatLngIn
    departure_time: Optional[UTCDateTime] = None


class RouteStepOut(BaseModel):
    instruction: str
    distance_m: float
    duration_sec: float
    name: str = ""


class RouteOptionOut(BaseModel):
    index: int
    summary: str
    distance_m: float
    duration_sec: float  # thời gian gốc của nhà cung cấp
    est_duration_sec: float  # đã nhân hệ số giờ cao điểm
    traffic_factor: float
    polyline: str
    steps: List[RouteStepOut] = []
    eta_at: Optional[UTCDateTime] = None  # = departure_time + est_duration (nếu có departure_time)


class RoutePreviewOut(BaseModel):
    provider: str
    has_live_traffic: bool
    traffic_note: str
    routes: List[RouteOptionOut]


class PlaceOut(BaseModel):
    label: str
    lat: float
    lng: float
    kind: str = ""


# ==================== TRIP ====================
class TripCreate(BaseModel):
    vehicle_id: int
    origin_name: str = Field(..., min_length=2, max_length=255)
    origin_lat: float = Field(..., ge=-90, le=90)
    origin_lng: float = Field(..., ge=-180, le=180)
    dest_name: str = Field(..., min_length=2, max_length=255)
    dest_lat: float = Field(..., ge=-90, le=90)
    dest_lng: float = Field(..., ge=-180, le=180)
    departure_time: UTCDateTime
    total_seats: int = Field(..., ge=1, le=32)
    price_per_seat: float = Field(..., ge=0, le=5_000_000)
    notes: Optional[str] = Field(None, max_length=500)
    route_index: int = Field(0, ge=0, le=5)
    auto_accept: bool = False


class TripUpdate(BaseModel):
    origin_name: Optional[str] = Field(None, min_length=2, max_length=255)
    origin_lat: Optional[float] = Field(None, ge=-90, le=90)
    origin_lng: Optional[float] = Field(None, ge=-180, le=180)
    dest_name: Optional[str] = Field(None, min_length=2, max_length=255)
    dest_lat: Optional[float] = Field(None, ge=-90, le=90)
    dest_lng: Optional[float] = Field(None, ge=-180, le=180)
    departure_time: Optional[UTCDateTime] = None
    total_seats: Optional[int] = Field(None, ge=1, le=32)
    price_per_seat: Optional[float] = Field(None, ge=0, le=5_000_000)
    notes: Optional[str] = Field(None, max_length=500)
    route_index: Optional[int] = Field(None, ge=0, le=5)
    auto_accept: Optional[bool] = None


class TripReason(BaseModel):
    reason: str = Field(..., min_length=3, max_length=255)


class TripClone(BaseModel):
    departure_times: List[UTCDateTime] = Field(..., min_length=1, max_length=31)


class PositionUpdate(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)
    source: str = Field("gps", pattern="^(gps|sim)$")


class MatchInfo(BaseModel):
    type: str  # ENDPOINT | CORRIDOR | TEXT
    pickup_distance_km: Optional[float] = None
    drop_distance_km: Optional[float] = None
    segment_km: Optional[float] = None
    segment_unit_price: Optional[float] = None


class TripOut(ORM):
    id: int
    driver_id: int
    vehicle_id: int
    origin_name: str
    origin_lat: float
    origin_lng: float
    dest_name: str
    dest_lat: float
    dest_lng: float
    departure_time: UTCDateTime
    total_seats: int
    available_seats: int
    price_per_seat: float
    auto_accept: bool
    notes: Optional[str] = None
    status: str
    cancel_reason: Optional[str] = None
    is_dispatched: bool = False
    dispatched_by_id: Optional[int] = None
    distance_km: float
    route_distance_m: float
    route_duration_sec: float
    traffic_factor: float
    est_duration_sec: float
    planned_arrival_time: Optional[UTCDateTime] = None
    route_polyline: Optional[str] = None
    route_provider: str
    started_at: Optional[UTCDateTime] = None
    initial_eta_at: Optional[UTCDateTime] = None
    eta_at: Optional[UTCDateTime] = None
    remaining_duration_sec: Optional[float] = None
    progress_pct: float = 0.0
    arrived_at: Optional[UTCDateTime] = None
    created_at: UTCDateTime
    driver: Optional[UserPublic] = None
    vehicle: Optional[VehicleOut] = None


class TripSearchItem(TripOut):
    match: Optional[MatchInfo] = None


class TripPage(BaseModel):
    items: List[TripSearchItem]
    total: int
    page: int
    page_size: int
    applied_radius_km: Optional[float] = None


class TripLiveOut(BaseModel):
    trip_id: int
    status: str
    lat: Optional[float] = None
    lng: Optional[float] = None
    position_at: Optional[UTCDateTime] = None
    started_at: Optional[UTCDateTime] = None
    initial_eta_at: Optional[UTCDateTime] = None
    eta_at: Optional[UTCDateTime] = None
    remaining_duration_sec: Optional[float] = None
    progress_pct: float = 0.0
    delay_minutes: float = 0.0
    arrived_at: Optional[UTCDateTime] = None


class CloneResult(BaseModel):
    created: List[TripOut]
    skipped: List[Dict[str, Any]]


# ==================== BOOKING ====================
class BookingCreate(BaseModel):
    trip_id: int
    seats_booked: int = Field(..., ge=1, le=32)
    booking_mode: str = Field("SHARED", pattern="^(SHARED|CHARTER)$")
    pickup_name: Optional[str] = Field(None, max_length=255)
    pickup_lat: Optional[float] = Field(None, ge=-90, le=90)
    pickup_lng: Optional[float] = Field(None, ge=-180, le=180)
    dropoff_name: Optional[str] = Field(None, max_length=255)
    dropoff_lat: Optional[float] = Field(None, ge=-90, le=90)
    dropoff_lng: Optional[float] = Field(None, ge=-180, le=180)
    pickup_note: Optional[str] = Field(None, max_length=255)


class BookingUpdate(BaseModel):
    seats_booked: Optional[int] = Field(None, ge=1, le=32)
    booking_mode: Optional[str] = Field(None, pattern="^(SHARED|CHARTER)$")
    pickup_name: Optional[str] = Field(None, max_length=255)
    pickup_lat: Optional[float] = Field(None, ge=-90, le=90)
    pickup_lng: Optional[float] = Field(None, ge=-180, le=180)
    dropoff_name: Optional[str] = Field(None, max_length=255)
    dropoff_lat: Optional[float] = Field(None, ge=-90, le=90)
    dropoff_lng: Optional[float] = Field(None, ge=-180, le=180)
    pickup_note: Optional[str] = Field(None, max_length=255)


class BookingQuoteRequest(BaseModel):
    trip_id: int
    seats_booked: int = Field(1, ge=1, le=32)
    booking_mode: str = Field("SHARED", pattern="^(SHARED|CHARTER)$")
    pickup_lat: Optional[float] = Field(None, ge=-90, le=90)
    pickup_lng: Optional[float] = Field(None, ge=-180, le=180)
    dropoff_lat: Optional[float] = Field(None, ge=-90, le=90)
    dropoff_lng: Optional[float] = Field(None, ge=-180, le=180)


class BookingQuoteOut(BaseModel):
    trip_id: int
    booking_mode: str
    seats_booked: int
    segment_km: float
    trip_km: float
    ratio: float
    start_pct: float
    end_pct: float
    available_seats_on_segment: int
    can_book_segment: bool
    unit_price: float
    total_price: float
    full_route_compare_price: float
    saved_vs_full_route: float


class BookingReason(BaseModel):
    reason: str = Field(..., min_length=3, max_length=255)


class ReviewCreate(BaseModel):
    booking_id: int
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = Field(None, max_length=500)


class ReviewOut(ORM):
    id: int
    trip_id: int
    booking_id: int
    reviewer_id: int
    reviewee_id: int
    reviewer_role: str
    rating: int
    comment: Optional[str] = None
    created_at: UTCDateTime
    reviewer: Optional[UserPublic] = None


class CoPassengerOut(BaseModel):
    id: int
    full_name: str
    seats_booked: int
    booking_mode: str = "SHARED"
    segment_km: Optional[float] = None
    pickup_name: Optional[str] = None
    dropoff_name: Optional[str] = None
    pax_rating_avg: float = 5.0


class TripBookingItemOut(ORM):
    id: int
    trip_id: int
    passenger_id: int
    seats_booked: int
    total_price: float
    booking_mode: str = "SHARED"
    segment_km: Optional[float] = None
    route_start_pct: float = 0.0
    route_end_pct: float = 100.0
    pickup_name: Optional[str] = None
    pickup_lat: Optional[float] = None
    pickup_lng: Optional[float] = None
    dropoff_name: Optional[str] = None
    dropoff_lat: Optional[float] = None
    dropoff_lng: Optional[float] = None
    pickup_note: Optional[str] = None
    pickup_eta_at: Optional[UTCDateTime] = None
    status: str
    expires_at: Optional[UTCDateTime] = None
    confirmed_at: Optional[UTCDateTime] = None
    cancelled_by: Optional[str] = None
    cancel_reason: Optional[str] = None
    is_late_cancel: bool = False
    is_paid: bool = False
    paid_at: Optional[UTCDateTime] = None
    created_at: UTCDateTime
    updated_at: UTCDateTime
    passenger: Optional[UserContact] = None
    reviews: List[ReviewOut] = []


class MyTripOut(TripOut):
    pending_count: int = 0
    confirmed_count: int = 0
    bookings: List[TripBookingItemOut] = []


class BookingOut(TripBookingItemOut):
    driver_contact: Optional[UserContact] = None
    trip: Optional[TripOut] = None
    co_passengers: List[CoPassengerOut] = []


# ==================== CHAT ====================
class ConversationCreate(BaseModel):
    trip_id: int
    passenger_id: Optional[int] = None  # tài xế bắt buộc nêu hành khách


class MessageCreate(BaseModel):
    content: str = Field(..., min_length=1, max_length=1000)


class TripAlertCreate(BaseModel):
    alert_type: str = Field(
        ...,
        pattern="^(departing_soon|at_pickup|arriving_soon|passenger_at_pickup|passenger_wait_5m|passenger_ready_dropoff)$",
    )


class MessageOut(ORM):
    id: int
    conversation_id: int
    trip_id: int
    sender_id: int
    receiver_id: int
    content: str
    is_read: bool
    read_at: Optional[UTCDateTime] = None
    sent_at: UTCDateTime


class ConversationOut(BaseModel):
    id: int
    trip_id: int
    trip_status: str
    origin_name: str
    dest_name: str
    departure_time: UTCDateTime
    other_user: UserPublic
    other_phone: Optional[str] = None
    vehicle_info: Optional[str] = None
    my_role: str  # DRIVER | PASSENGER
    booking_status: Optional[str] = None
    seats_booked: Optional[int] = None
    total_price: Optional[float] = None
    pickup_name: Optional[str] = None
    dropoff_name: Optional[str] = None
    pickup_eta_at: Optional[UTCDateTime] = None
    eta_at: Optional[UTCDateTime] = None
    planned_arrival_time: Optional[UTCDateTime] = None
    progress_pct: float = 0.0
    remaining_duration_sec: Optional[float] = None
    last_message: Optional[MessageOut] = None
    unread_count: int = 0
    last_message_at: UTCDateTime
    is_readonly: bool = False
    has_booking: bool = False


# ==================== NOTIFICATION / RIDE REQUEST ====================
class NotificationOut(ORM):
    id: int
    type: str
    title: str
    body: Optional[str] = None
    link: Optional[str] = None
    is_read: bool
    created_at: UTCDateTime


class NotificationList(BaseModel):
    items: List[NotificationOut]
    unread_count: int


class RideRequestCreate(BaseModel):
    origin_name: str = Field(..., min_length=2, max_length=255)
    origin_lat: float
    origin_lng: float
    dest_name: str = Field(..., min_length=2, max_length=255)
    dest_lat: float
    dest_lng: float
    depart_from: UTCDateTime
    depart_to: UTCDateTime
    seats: int = Field(1, ge=1, le=32)
    booking_mode: str = Field("SHARED", pattern="^(SHARED|CHARTER)$")
    note: Optional[str] = Field(None, max_length=300)


class RideRequestQuoteIn(BaseModel):
    origin_lat: float = Field(..., ge=-90, le=90)
    origin_lng: float = Field(..., ge=-180, le=180)
    dest_lat: float = Field(..., ge=-90, le=90)
    dest_lng: float = Field(..., ge=-180, le=180)
    seats: int = Field(1, ge=1, le=32)
    booking_mode: str = Field("SHARED", pattern="^(SHARED|CHARTER)$")
    departure_time: Optional[UTCDateTime] = None


class RideRequestOut(ORM):
    id: int
    user_id: int
    origin_name: str
    origin_lat: float
    origin_lng: float
    dest_name: str
    dest_lat: float
    dest_lng: float
    depart_from: UTCDateTime
    depart_to: UTCDateTime
    seats: int
    booking_mode: str = "SHARED"
    distance_km: float = 0.0
    estimated_price: float = 0.0
    assigned_trip_id: Optional[int] = None
    note: Optional[str] = None
    status: str
    created_at: UTCDateTime
    user: Optional[UserPublic] = None


class InviteIn(BaseModel):
    trip_id: int


# ==================== ADMIN DISPATCH ====================
class DispatchCreateTripIn(BaseModel):
    request_ids: List[int] = Field(..., min_length=1, max_length=20)
    driver_id: int
    vehicle_id: int
    departure_time: Optional[UTCDateTime] = None
    notes: Optional[str] = Field(None, max_length=500)


class DispatchAssignRequestIn(BaseModel):
    request_id: int
    trip_id: int


class DispatchReassignDriverIn(BaseModel):
    driver_id: int
    vehicle_id: int
    reason: str = Field(..., min_length=2, max_length=255)
