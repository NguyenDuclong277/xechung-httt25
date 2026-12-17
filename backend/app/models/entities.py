"""Các lớp Thực thể (<<entity>>) của hệ thống Car Pooling. Mọi thời điểm lưu theo UTC (naive)."""
from datetime import timedelta
from sqlalchemy import (
    Boolean, Column, DateTime, Float, ForeignKey, Index, Integer, String, Unicode, UnicodeText,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.core.config import utcnow
from app.core.database import Base

ACTIVE_TRIP_STATUSES = ("OPEN", "FULL", "IN_PROGRESS")
ACTIVE_BOOKING_STATUSES = ("PENDING", "CONFIRMED")


class User(Base):
    """Người dùng: có thể vừa là Tài xế vừa là Hành khách; role ADMIN để quản trị."""
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, autoincrement=True)
    full_name = Column(Unicode(100), nullable=False)
    email = Column(String(120), unique=True, index=True, nullable=False)
    phone = Column(String(20), nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(20), default="USER", nullable=False)  # USER | ADMIN
    department = Column(Unicode(100), nullable=True)  # Đơn vị / nghề nghiệp
    avatar_url = Column(String(255), nullable=True)
    rating_avg = Column(Float, default=0.0, nullable=False)  # uy tín với vai trò TÀI XẾ
    rating_count = Column(Integer, default=0, nullable=False)
    pax_rating_avg = Column(Float, default=0.0, nullable=False)  # uy tín với vai trò HÀNH KHÁCH
    pax_rating_count = Column(Integer, default=0, nullable=False)
    driver_status = Column(String(20), default="AVAILABLE", nullable=False)  # AVAILABLE | BUSY
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    vehicles = relationship("Vehicle", back_populates="driver", cascade="all, delete-orphan")
    driven_trips = relationship("Trip", back_populates="driver", foreign_keys="Trip.driver_id")
    bookings = relationship("Booking", back_populates="passenger", foreign_keys="Booking.passenger_id")

    def apply_rating(self, score: int, as_driver: bool) -> float:
        if as_driver:
            total = self.rating_avg * self.rating_count + score
            self.rating_count += 1
            self.rating_avg = round(total / self.rating_count, 2)
            return self.rating_avg
        total = self.pax_rating_avg * self.pax_rating_count + score
        self.pax_rating_count += 1
        self.pax_rating_avg = round(total / self.pax_rating_count, 2)
        return self.pax_rating_avg


class Vehicle(Base):
    __tablename__ = "vehicles"

    id = Column(Integer, primary_key=True, autoincrement=True)
    driver_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    license_plate = Column(String(30), unique=True, nullable=False)
    brand = Column(Unicode(60), nullable=False)
    model = Column(Unicode(60), nullable=False)
    color = Column(Unicode(40), nullable=False)
    seat_capacity = Column(Integer, nullable=False)  # tổng số chỗ, gồm cả tài xế
    year = Column(Integer, default=2023, nullable=False)
    is_verified = Column(Boolean, default=False, nullable=False)

    driver = relationship("User", back_populates="vehicles")
    trips = relationship("Trip", back_populates="vehicle")

    @property
    def max_shared_seats(self) -> int:
        """Số ghế tối đa chia sẻ cho khách = sức chứa - 1 chỗ của tài xế (tối đa 32 chỗ)."""
        return min(32, max(self.seat_capacity - 1, 0))

    def validate_seat_capacity(self, requested_seats: int) -> bool:
        return 0 < requested_seats <= self.max_shared_seats


class Trip(Base):
    """Chuyến xe chia sẻ. Vòng đời: OPEN <-> FULL -> IN_PROGRESS -> COMPLETED | CANCELLED | EXPIRED."""
    __tablename__ = "trips"
    __table_args__ = (Index("ix_trips_status_departure", "status", "departure_time"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    driver_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=False)

    origin_name = Column(Unicode(255), nullable=False)
    origin_lat = Column(Float, nullable=False)
    origin_lng = Column(Float, nullable=False)
    dest_name = Column(Unicode(255), nullable=False)
    dest_lat = Column(Float, nullable=False)
    dest_lng = Column(Float, nullable=False)
    origin_norm = Column(Unicode(255), nullable=False, default="")  # tên không dấu để tìm kiếm
    dest_norm = Column(Unicode(255), nullable=False, default="")

    departure_time = Column(DateTime, nullable=False)  # UTC
    total_seats = Column(Integer, nullable=False)
    available_seats = Column(Integer, nullable=False)
    price_per_seat = Column(Float, nullable=False)
    auto_accept = Column(Boolean, default=False, nullable=False)
    notes = Column(Unicode(500), nullable=True)
    status = Column(String(20), default="OPEN", nullable=False, index=True)
    cancel_reason = Column(Unicode(255), nullable=True)
    is_dispatched = Column(Boolean, default=False, nullable=False)
    dispatched_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    # --- Lộ trình & thời gian dự kiến (định tuyến) ---
    distance_km = Column(Float, default=0.0, nullable=False)
    route_distance_m = Column(Float, default=0.0, nullable=False)
    route_duration_sec = Column(Float, default=0.0, nullable=False)  # thời gian gốc của nhà cung cấp
    traffic_factor = Column(Float, default=1.0, nullable=False)
    est_duration_sec = Column(Float, default=0.0, nullable=False)  # đã nhân hệ số giờ cao điểm
    planned_arrival_time = Column(DateTime, nullable=True)  # = departure_time + est_duration
    route_polyline = Column(UnicodeText, nullable=True)  # Encoded Polyline (precision 5)
    route_provider = Column(String(20), default="straight", nullable=False)

    # --- Thực hiện chuyến đi (theo dõi & ETA) ---
    started_at = Column(DateTime, nullable=True)
    initial_eta_at = Column(DateTime, nullable=True)  # ETA tính tại lúc bấm Bắt đầu
    eta_at = Column(DateTime, nullable=True)  # ETA hiện tại (cập nhật theo vị trí)
    remaining_duration_sec = Column(Float, nullable=True)
    progress_pct = Column(Float, default=0.0, nullable=False)
    last_lat = Column(Float, nullable=True)
    last_lng = Column(Float, nullable=True)
    last_position_at = Column(DateTime, nullable=True)
    last_eta_refresh_at = Column(DateTime, nullable=True)
    arrived_at = Column(DateTime, nullable=True)

    created_at = Column(DateTime, default=utcnow, nullable=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    driver = relationship("User", back_populates="driven_trips", foreign_keys=[driver_id])
    vehicle = relationship("Vehicle", back_populates="trips")
    bookings = relationship("Booking", back_populates="trip", cascade="all, delete-orphan")
    conversations = relationship("Conversation", back_populates="trip", cascade="all, delete-orphan")
    reviews = relationship("Review", back_populates="trip", cascade="all, delete-orphan")

    @property
    def planned_end(self):
        return self.departure_time + timedelta(seconds=self.est_duration_sec or 0)

    def can_book(self, requested_seats: int) -> bool:
        return (
            self.status == "OPEN"
            and requested_seats > 0
            and self.available_seats >= requested_seats
            and self.departure_time > utcnow()
        )

    def reserve_seats(self, seats: int) -> None:
        if self.available_seats < seats:
            raise ValueError("Số ghế trống không đủ để xác nhận yêu cầu này")
        self.available_seats -= seats
        if self.available_seats == 0 and self.status == "OPEN":
            self.status = "FULL"

    def release_seats(self, seats: int) -> None:
        self.available_seats = min(self.total_seats, self.available_seats + seats)
        if self.status == "FULL" and self.available_seats > 0:
            self.status = "OPEN"


class Booking(Base):
    """Phiếu đặt chỗ. PENDING -> CONFIRMED -> COMPLETED | NO_SHOW; hoặc REJECTED | CANCELLED | EXPIRED."""
    __tablename__ = "bookings"
    __table_args__ = (Index("ix_bookings_trip_status", "trip_id", "status"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    trip_id = Column(Integer, ForeignKey("trips.id"), nullable=False)
    passenger_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    seats_booked = Column(Integer, nullable=False)
    total_price = Column(Float, nullable=False)
    booking_mode = Column(String(20), default="SHARED", nullable=False)  # SHARED | CHARTER
    segment_km = Column(Float, nullable=True)
    route_start_pct = Column(Float, default=0.0, nullable=False)
    route_end_pct = Column(Float, default=100.0, nullable=False)

    pickup_name = Column(Unicode(255), nullable=True)
    pickup_lat = Column(Float, nullable=True)
    pickup_lng = Column(Float, nullable=True)
    dropoff_name = Column(Unicode(255), nullable=True)
    dropoff_lat = Column(Float, nullable=True)
    dropoff_lng = Column(Float, nullable=True)
    pickup_note = Column(Unicode(255), nullable=True)
    pickup_eta_at = Column(DateTime, nullable=True)  # dự kiến xe tới điểm đón (tính khi bắt đầu chuyến)

    status = Column(String(20), default="PENDING", nullable=False)
    expires_at = Column(DateTime, nullable=True)  # hạn tài xế phản hồi
    confirmed_at = Column(DateTime, nullable=True)
    cancelled_by = Column(String(20), nullable=True)  # PASSENGER | DRIVER | SYSTEM
    cancel_reason = Column(Unicode(255), nullable=True)  # lý do hủy / từ chối
    is_late_cancel = Column(Boolean, default=False, nullable=False)
    is_paid = Column(Boolean, default=False, nullable=False)
    paid_at = Column(DateTime, nullable=True)

    created_at = Column(DateTime, default=utcnow, nullable=False)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow, nullable=False)

    trip = relationship("Trip", back_populates="bookings")
    passenger = relationship("User", back_populates="bookings", foreign_keys=[passenger_id])
    reviews = relationship("Review", back_populates="booking", cascade="all, delete-orphan")


class Conversation(Base):
    """Hội thoại riêng 1-1 giữa Tài xế và một Hành khách trong phạm vi một chuyến."""
    __tablename__ = "conversations"
    __table_args__ = (UniqueConstraint("trip_id", "passenger_id", name="uq_conversation_trip_passenger"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    trip_id = Column(Integer, ForeignKey("trips.id"), nullable=False)
    passenger_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    driver_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)
    last_message_at = Column(DateTime, default=utcnow, nullable=False)

    trip = relationship("Trip", back_populates="conversations")
    passenger = relationship("User", foreign_keys=[passenger_id])
    driver = relationship("User", foreign_keys=[driver_id])
    messages = relationship("Message", back_populates="conversation", cascade="all, delete-orphan")


class Message(Base):
    __tablename__ = "messages"

    id = Column(Integer, primary_key=True, autoincrement=True)
    conversation_id = Column(Integer, ForeignKey("conversations.id"), nullable=False, index=True)
    trip_id = Column(Integer, ForeignKey("trips.id"), nullable=False)
    sender_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    receiver_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    content = Column(Unicode(1000), nullable=False)
    is_read = Column(Boolean, default=False, nullable=False)
    read_at = Column(DateTime, nullable=True)
    sent_at = Column(DateTime, default=utcnow, nullable=False)

    conversation = relationship("Conversation", back_populates="messages")
    sender = relationship("User", foreign_keys=[sender_id])


class Review(Base):
    """Đánh giá hai chiều: hành khách -> tài xế và tài xế -> hành khách (mỗi bên 1 lần/đặt chỗ)."""
    __tablename__ = "reviews"
    __table_args__ = (UniqueConstraint("booking_id", "reviewer_id", name="uq_review_booking_reviewer"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    trip_id = Column(Integer, ForeignKey("trips.id"), nullable=False)
    booking_id = Column(Integer, ForeignKey("bookings.id"), nullable=False)
    reviewer_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    reviewee_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    reviewer_role = Column(String(12), nullable=False)  # PASSENGER | DRIVER
    rating = Column(Integer, nullable=False)
    comment = Column(Unicode(500), nullable=True)
    created_at = Column(DateTime, default=utcnow, nullable=False)

    trip = relationship("Trip", back_populates="reviews")
    booking = relationship("Booking", back_populates="reviews")
    reviewer = relationship("User", foreign_keys=[reviewer_id])
    reviewee = relationship("User", foreign_keys=[reviewee_id])


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    type = Column(String(40), nullable=False)
    title = Column(Unicode(150), nullable=False)
    body = Column(Unicode(500), nullable=True)
    link = Column(String(120), nullable=True)
    is_read = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=utcnow, nullable=False)


class RideRequest(Base):
    """Tin tìm xe của hành khách khi chưa có chuyến phù hợp."""
    __tablename__ = "ride_requests"

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    origin_name = Column(Unicode(255), nullable=False)
    origin_lat = Column(Float, nullable=False)
    origin_lng = Column(Float, nullable=False)
    dest_name = Column(Unicode(255), nullable=False)
    dest_lat = Column(Float, nullable=False)
    dest_lng = Column(Float, nullable=False)
    depart_from = Column(DateTime, nullable=False)  # UTC
    depart_to = Column(DateTime, nullable=False)
    seats = Column(Integer, default=1, nullable=False)
    booking_mode = Column(String(20), default="SHARED", nullable=False)  # SHARED | CHARTER
    distance_km = Column(Float, default=0.0, nullable=False)
    estimated_price = Column(Float, default=0.0, nullable=False)
    assigned_trip_id = Column(Integer, ForeignKey("trips.id"), nullable=True)
    note = Column(Unicode(300), nullable=True)
    status = Column(String(12), default="OPEN", nullable=False)  # OPEN | DISPATCHED | CLOSED | EXPIRED
    created_at = Column(DateTime, default=utcnow, nullable=False)

    user = relationship("User")


class AppSetting(Base):
    __tablename__ = "app_settings"

    key = Column(String(50), primary_key=True)
    value = Column(String(60), nullable=False)
