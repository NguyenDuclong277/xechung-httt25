"""
Bộ tạo dữ liệu mẫu toàn diện (Idempotent Demo Seeder) cho hệ thống XeChung (HTTT25).
Chạy độc lập bất kỳ lúc nào trước buổi báo cáo để làm mới toàn bộ mốc thời gian theo hiện tại:
    cd backend
    python -m app.services.demo_seed --export-snapshot
"""
import argparse
import json
from datetime import datetime, timedelta
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.config import SETTING_DEFS, utcnow
from app.core.database import Base, SessionLocal, engine
from app.core.geo import decode_polyline, normalize_text
from app.core.security import SecurityManager
from app.models.entities import (
    AppSetting,
    Booking,
    Conversation,
    Message,
    Notification,
    Review,
    RideRequest,
    Trip,
    User,
    Vehicle,
)
from app.services.pricing import SegmentPricingService
from app.services.settings_service import SettingsService
from app.services.trips import TripController

DEMO_TAG = "[DEMO]"

# Tọa độ chuẩn các địa danh thực tế tại TP.HCM & vùng phụ cận
PLACES: Dict[str, Tuple[str, float, float]] = {
    "BEN_THANH": ("Chợ Bến Thành, Quận 1, TP.HCM", 10.7725, 106.6980),
    "TSN": ("Sân bay Tân Sơn Nhất (Ga Quốc nội), Tân Bình, TP.HCM", 10.8188, 106.6519),
    "LANDMARK": ("Vinhomes Central Park - Landmark 81, Bình Thạnh, TP.HCM", 10.7950, 106.7218),
    "BINH_TRIEU": ("Ngã tư Bình Triệu, TP. Thủ Đức, TP.HCM", 10.8264, 106.7145),
    "AN_PHU": ("Nút giao An Phú, TP. Thủ Đức, TP.HCM", 10.7998, 106.7533),
    "KhuCNC": ("Khu Công nghệ cao TP.HCM, TP. Thủ Đức, TP.HCM", 10.8411, 106.7900),
    "VGP": ("Vinhomes Grand Park, TP. Thủ Đức, TP.HCM", 10.8428, 106.8286),
    "DHQG": ("Khu đô thị ĐHQG TP.HCM, TP. Thủ Đức, TP.HCM", 10.8753, 106.8007),
    "BX_MIEN_DONG": ("Bến xe Miền Đông Mới, TP. Thủ Đức, TP.HCM", 10.8794, 106.8143),
    "CRESCENT": ("Crescent Mall - Phú Mỹ Hưng, Quận 7, TP.HCM", 10.7292, 106.7186),
    "AEON_TAN_PHU": ("Aeon Mall Tân Phú Celadon, Tân Phú, TP.HCM", 10.8017, 106.6174),
    "VSIP1": ("KCN VSIP 1, Thuận An, Bình Dương", 10.9412, 106.7165),
    "TDM": ("Trung tâm TP. Thủ Dầu Một, Bình Dương", 10.9804, 106.6519),
    "BIEN_HOA": ("Quảng trường Tỉnh Đồng Nai, TP. Biên Hòa, Đồng Nai", 10.9486, 106.8226),
    "LONG_THANH": ("Ngã ba Long Thành, Đồng Nai", 10.7885, 106.9522),
    "VUNG_TAU": ("Bãi Sau - Thùy Vân, TP. Vũng Tàu, Bà Rịa - Vũng Tàu", 10.3358, 107.0886),
    "TAY_NINH": ("Trung tâm TP. Tây Ninh, Tỉnh Tây Ninh", 11.3100, 106.0983),
    "TAN_AN": ("Trung tâm TP. Tân An, Long An", 10.5359, 106.4137),
    "BAO_LOC": ("Trung tâm TP. Bảo Lộc, Lâm Đồng", 11.5479, 107.8077),
    "DA_LAT": ("Quảng trường Lâm Viên, TP. Đà Lạt, Lâm Đồng", 11.9404, 108.4383),
}

_ROUTE_CACHE: Dict[Tuple[str, str], dict] = {}


def _get_route_meta(db: Session, o_key: str, d_key: str, dep_time: datetime) -> dict:
    _, o_lat, o_lng = PLACES[o_key]
    _, d_lat, d_lng = PLACES[d_key]
    cache_key = (o_key, d_key)
    if cache_key not in _ROUTE_CACHE:
        _ROUTE_CACHE[cache_key] = TripController._compute_route_fields(
            db, o_lat, o_lng, d_lat, d_lng, dep_time
        )
    base = dict(_ROUTE_CACHE[cache_key])
    settings = SettingsService.all(db)
    factor = SettingsService.traffic_factor(settings, dep_time)
    est_sec = round(base["route_duration_sec"] * factor, 1)
    base["traffic_factor"] = round(factor, 2)
    base["est_duration_sec"] = est_sec
    base["planned_arrival_time"] = dep_time + timedelta(seconds=est_sec)
    return base


def _point_along_polyline(polyline: Optional[str], pct: float, fallback: Tuple[float, float]) -> Tuple[float, float]:
    pts = decode_polyline(polyline or "")
    if not pts:
        return fallback
    idx = min(len(pts) - 1, max(0, int(round((pct / 100.0) * (len(pts) - 1)))))
    return pts[idx]


def _cleanup_previous_demo_and_test_data(db: Session) -> None:
    """Dọn sạch các chuyến rác do pytest tạo và bản demo lần chạy trước để có thể chạy lặp lại an toàn."""
    pytest_origins = {"Chợ Bến Thành, Quận 1, TP.HCM", "Chợ Bến Thành, Quận 1"}
    pytest_dests = {
        "Sân bay Tân Sơn Nhất, Tân Bình, TP.HCM",
        "Landmark 81, Bình Thạnh, TP.HCM",
        "Khu đô thị ĐHQG TP.HCM, TP. Thủ Đức",
        "Sân bay Tân Sơn Nhất",
    }

    stale_trips = []
    for t in db.query(Trip).all():
        is_demo = bool(t.notes and DEMO_TAG in t.notes)
        is_pytest = (
            t.id > 157
            and (t.notes is None or t.notes.strip() == "")
            and t.origin_name in pytest_origins
            and t.dest_name in pytest_dests
        )
        if is_demo or is_pytest:
            stale_trips.append(t)

    stale_ids = [t.id for t in stale_trips]
    if stale_ids:
        db.query(RideRequest).filter(RideRequest.assigned_trip_id.in_(stale_ids)).update(
            {RideRequest.assigned_trip_id: None}, synchronize_session=False
        )
        conv_ids = [
            cid for (cid,) in db.query(Conversation.id).filter(Conversation.trip_id.in_(stale_ids)).all()
        ]
        if conv_ids:
            db.query(Message).filter(Message.conversation_id.in_(conv_ids)).delete(synchronize_session=False)
            db.query(Conversation).filter(Conversation.id.in_(conv_ids)).delete(synchronize_session=False)
        db.query(Review).filter(Review.trip_id.in_(stale_ids)).delete(synchronize_session=False)
        db.query(Booking).filter(Booking.trip_id.in_(stale_ids)).delete(synchronize_session=False)
        db.query(Trip).filter(Trip.id.in_(stale_ids)).delete(synchronize_session=False)

    # Xóa các yêu cầu đặt chuyến cũ đã hết hạn hoặc thuộc bản demo trước
    for r in db.query(RideRequest).all():
        if r.status == "EXPIRED" or (r.note and DEMO_TAG in r.note) or r.origin_name in pytest_origins:
            db.delete(r)

    # Dọn thông báo demo cũ
    db.query(Notification).filter(Notification.body.like(f"%{DEMO_TAG}%")).delete(synchronize_session=False)
    db.commit()


def _ensure_settings_and_users(db: Session) -> Tuple[Dict[str, User], Dict[str, Vehicle]]:
    existing_keys = {s.key for s in db.query(AppSetting).all()}
    for k, meta in SETTING_DEFS.items():
        if k not in existing_keys:
            db.add(AppSetting(key=k, value=str(meta[0])))
    db.commit()
    SettingsService.invalidate()

    pw_hash = SecurityManager.hash_password("123456")

    user_specs = [
        ("admin@carpool.vn", "Nguyễn Quản Trị (Admin)", "0901000111", "ADMIN", "Quản trị hệ thống", "AVAILABLE"),
        ("tuan.tran@carpool.vn", "Trần Minh Tuấn", "0902111222", "USER", "Kỹ sư Cầu đường · TP. Thủ Đức", "AVAILABLE"),
        ("nam.le@carpool.vn", "Lê Hoàng Nam", "0903222333", "USER", "Chuyên viên Tài chính · Quận 1", "AVAILABLE"),
        ("huong.pham@carpool.vn", "Phạm Thu Hương", "0904333444", "USER", "Trưởng phòng Nhân sự · Bình Thạnh", "AVAILABLE"),
        ("huy.do@carpool.vn", "Đỗ Quang Huy", "0905444555", "USER", "Kiến trúc sư · TP. Thủ Đức", "AVAILABLE"),
        ("linh.vo@carpool.vn", "Võ Thùy Linh", "0906555666", "USER", "Tư vấn Bất động sản · Quận 7", "AVAILABLE"),
        ("minh.nguyen@carpool.vn", "Nguyễn Đức Minh", "0907666777", "USER", "Quản lý Sản xuất · Bình Dương", "BUSY"),
        ("khoa.dang@carpool.vn", "Đặng Anh Khoa", "0908123888", "USER", "Tài xế Chuyên tuyến Liên tỉnh · Thủ Đức", "AVAILABLE"),
        ("mai.hoang@carpool.vn", "Hoàng Ngọc Mai", "0913456789", "USER", "Chuyên viên Ngân hàng · Quận 1", "AVAILABLE"),
        ("bao.phan@carpool.vn", "Phan Quốc Bảo", "0937654321", "USER", "Kỹ sư Phần mềm · Khu CNC Thủ Đức", "AVAILABLE"),
        ("thao.bui@carpool.vn", "Bùi Phương Thảo", "0982334455", "USER", "Giảng viên ĐHQG · TP. Thủ Đức", "AVAILABLE"),
    ]

    users: Dict[str, User] = {}
    for email, full_name, phone, role, dept, d_status in user_specs:
        u = db.query(User).filter(User.email == email).first()
        if not u:
            u = User(
                full_name=full_name,
                email=email,
                phone=phone,
                password_hash=pw_hash,
                role=role,
                department=dept,
                driver_status=d_status,
                is_active=True,
            )
            db.add(u)
            db.flush()
        else:
            u.driver_status = d_status
            u.is_active = True
            if not u.department or u.department in ("Q.9", "Q.1", "Q.7", "admin"):
                u.department = dept
        users[email] = u

    vehicle_specs = [
        ("VF8_TUAN", "tuan.tran@carpool.vn", "51K-568.89", "VinFast", "VF8 Eco", "Trắng Ngọc Trai", 5, 2024, True),
        ("CX5_NAM", "nam.le@carpool.vn", "51H-912.34", "Mazda", "CX-5 Luxury", "Đỏ Pha Lê", 5, 2023, True),
        ("CITY_HUONG", "huong.pham@carpool.vn", "51G-778.12", "Honda", "City RS", "Xám Titan", 5, 2023, True),
        ("VELOZ_LINH", "linh.vo@carpool.vn", "51K-345.67", "Toyota", "Veloz Cross", "Bạc Ánh Kim", 7, 2024, True),
        ("XPANDER_MINH", "minh.nguyen@carpool.vn", "61A-888.21", "Mitsubishi", "Xpander AT", "Đen Ánh Kim", 7, 2023, True),
        ("VF6_HUY_PENDING", "huy.do@carpool.vn", "49K1-357277", "VinFast", "VF6 Promax", "Xanh Rêu", 5, 2025, False),
        ("CARNIVAL_KHOA", "khoa.dang@carpool.vn", "51K-909.88", "Kia", "Carnival Signature", "Đen Sang Trọng", 7, 2024, True),
        ("LIMO_KHOA", "khoa.dang@carpool.vn", "51B-689.99", "Ford", "Transit Limousine", "Trắng Kem", 10, 2024, True),
    ]

    vehicles: Dict[str, Vehicle] = {}
    for code, driver_email, plate, brand, model, color, cap, year, verified in vehicle_specs:
        drv = users[driver_email]
        v = db.query(Vehicle).filter(Vehicle.license_plate == plate).first()
        if not v:
            v = Vehicle(
                driver_id=drv.id,
                license_plate=plate,
                brand=brand,
                model=model,
                color=color,
                seat_capacity=cap,
                year=year,
                is_verified=verified,
            )
            db.add(v)
            db.flush()
        else:
            v.driver_id = drv.id
            v.is_verified = verified
        vehicles[code] = v

    db.commit()
    return users, vehicles


def _make_trip(
    db: Session,
    *,
    driver: User,
    vehicle: Vehicle,
    o_key: str,
    d_key: str,
    departure_time: datetime,
    total_seats: int,
    price_per_seat: float,
    auto_accept: bool = True,
    status: str = "OPEN",
    is_dispatched: bool = False,
    dispatched_by_id: Optional[int] = None,
    note_text: str = "",
) -> Trip:
    o_name, o_lat, o_lng = PLACES[o_key]
    d_name, d_lat, d_lng = PLACES[d_key]
    rt = _get_route_meta(db, o_key, d_key, departure_time)
    t = Trip(
        driver_id=driver.id,
        vehicle_id=vehicle.id,
        origin_name=o_name,
        origin_lat=o_lat,
        origin_lng=o_lng,
        dest_name=d_name,
        dest_lat=d_lat,
        dest_lng=d_lng,
        origin_norm=normalize_text(o_name),
        dest_norm=normalize_text(d_name),
        departure_time=departure_time,
        total_seats=total_seats,
        available_seats=total_seats,
        price_per_seat=price_per_seat,
        auto_accept=auto_accept,
        notes=f"{note_text} {DEMO_TAG}".strip(),
        status=status,
        is_dispatched=is_dispatched,
        dispatched_by_id=dispatched_by_id,
        created_at=min(utcnow(), departure_time - timedelta(hours=12)),
        **rt,
    )
    db.add(t)
    db.flush()
    return t


def _add_segment_booking(
    db: Session,
    *,
    trip: Trip,
    passenger: User,
    seats: int,
    p_key: str,
    d_key: str,
    booking_mode: str = "SHARED",
    status: str = "CONFIRMED",
    pickup_note: str = "Đón tại điểm hẹn mặt tiền đường chính",
    is_paid: bool = False,
    paid_at: Optional[datetime] = None,
    created_at: Optional[datetime] = None,
    expires_at: Optional[datetime] = None,
) -> Booking:
    settings = SettingsService.all(db)
    p_name, p_lat, p_lng = PLACES[p_key]
    d_name, d_lat, d_lng = PLACES[d_key]
    seg = SegmentPricingService.measure_segment_on_trip(trip, p_lat, p_lng, d_lat, d_lng)
    fare = SegmentPricingService.calculate_trip_booking_fare(
        trip,
        segment_km=seg["segment_km"],
        ratio=seg["ratio"],
        seats=seats,
        booking_mode=booking_mode,
        settings=settings,
    )
    eff_seats = trip.total_seats if booking_mode == "CHARTER" else seats
    c_time = created_at or min(utcnow(), trip.departure_time - timedelta(hours=3))
    b = Booking(
        trip_id=trip.id,
        passenger_id=passenger.id,
        seats_booked=eff_seats,
        total_price=fare["total_price"],
        booking_mode=booking_mode,
        segment_km=seg["segment_km"],
        route_start_pct=seg["start_pct"],
        route_end_pct=seg["end_pct"],
        pickup_name=p_name,
        pickup_lat=p_lat,
        pickup_lng=p_lng,
        dropoff_name=d_name,
        dropoff_lat=d_lat,
        dropoff_lng=d_lng,
        pickup_note=pickup_note,
        status=status,
        confirmed_at=c_time + timedelta(minutes=5) if status in ("CONFIRMED", "COMPLETED") else None,
        expires_at=expires_at,
        is_paid=is_paid,
        paid_at=paid_at,
        created_at=c_time,
        updated_at=c_time,
    )
    db.add(b)
    db.flush()
    if trip.status in ("OPEN", "FULL"):
        db.refresh(trip, attribute_names=["bookings"])
        SegmentPricingService.sync_trip_capacity_state(trip)
    elif status in ("CONFIRMED", "COMPLETED"):
        trip.available_seats = max(0, trip.available_seats - eff_seats)
    return b


def _recompute_all_user_ratings(db: Session) -> None:
    for u in db.query(User).all():
        drv_scores = [
            r.rating
            for r in db.query(Review).filter(Review.reviewee_id == u.id, Review.reviewer_role == "PASSENGER").all()
        ]
        pax_scores = [
            r.rating
            for r in db.query(Review).filter(Review.reviewee_id == u.id, Review.reviewer_role == "DRIVER").all()
        ]
        u.rating_count = len(drv_scores)
        u.rating_avg = round(sum(drv_scores) / len(drv_scores), 2) if drv_scores else 0.0
        u.pax_rating_count = len(pax_scores)
        u.pax_rating_avg = round(sum(pax_scores) / len(pax_scores), 2) if pax_scores else 0.0
    db.commit()


def seed_demo_data() -> dict:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        _cleanup_previous_demo_and_test_data(db)
        users, vehicles = _ensure_settings_and_users(db)
        now = utcnow().replace(second=0, microsecond=0)
        admin = users["admin@carpool.vn"]

        created_trips: List[Trip] = []
        created_bookings: List[Booking] = []
        created_requests: List[RideRequest] = []

        # =====================================================================
        # 1. HAI CHUYẾN XE ĐANG CHẠY TRỰC TIẾP (IN_PROGRESS - LIVE GPS & ETA)
        # =====================================================================
        live1_dep = now - timedelta(minutes=22)
        live1 = _make_trip(
            db,
            driver=users["nam.le@carpool.vn"],
            vehicle=vehicles["CX5_NAM"],
            o_key="DHQG",
            d_key="TSN",
            departure_time=live1_dep,
            total_seats=4,
            price_per_seat=75000,
            auto_accept=True,
            status="IN_PROGRESS",
            note_text="Xe chạy đại lộ Phạm Văn Đồng ra thẳng Ga Quốc nội, cốp rộng để vừa 3 vali.",
        )
        live1.started_at = live1_dep + timedelta(minutes=1)
        live1.progress_pct = 58.0
        live1.remaining_duration_sec = max(600.0, round(live1.est_duration_sec * 0.42, 1))
        live1.initial_eta_at = live1.started_at + timedelta(seconds=live1.est_duration_sec)
        live1.eta_at = now + timedelta(seconds=live1.remaining_duration_sec)
        cur_lat1, cur_lng1 = _point_along_polyline(
            live1.route_polyline, 58.0, (PLACES["BINH_TRIEU"][1], PLACES["BINH_TRIEU"][2])
        )
        live1.last_lat, live1.last_lng = cur_lat1, cur_lng1
        live1.last_position_at = now - timedelta(minutes=1)
        b_live1_a = _add_segment_booking(
            db,
            trip=live1,
            passenger=users["thao.bui@carpool.vn"],
            seats=1,
            p_key="DHQG",
            d_key="BINH_TRIEU",
            pickup_note="Đón cổng Nhà điều hành ĐHQG",
        )
        b_live1_b = _add_segment_booking(
            db,
            trip=live1,
            passenger=users["bao.phan@carpool.vn"],
            seats=2,
            p_key="BINH_TRIEU",
            d_key="TSN",
            pickup_note="Đón trước GigaMall Phạm Văn Đồng, có 1 vali xách tay",
        )
        b_live1_b.pickup_eta_at = now + timedelta(minutes=4)
        created_trips.append(live1)
        created_bookings.extend([b_live1_a, b_live1_b])

        # Chuyến Live #2: Chuyến liên tỉnh do Admin điều phối (is_dispatched=True)
        live2_dep = now - timedelta(minutes=48)
        live2 = _make_trip(
            db,
            driver=users["linh.vo@carpool.vn"],
            vehicle=vehicles["VELOZ_LINH"],
            o_key="BEN_THANH",
            d_key="VUNG_TAU",
            departure_time=live2_dep,
            total_seats=6,
            price_per_seat=160000,
            auto_accept=True,
            status="IN_PROGRESS",
            is_dispatched=True,
            dispatched_by_id=admin.id,
            note_text="[Điều phối Trung tâm] Tuyến Cao tốc Long Thành – Quốc lộ 51 đi Vũng Tàu.",
        )
        live2.started_at = live2_dep + timedelta(minutes=2)
        live2.progress_pct = 45.0
        live2.remaining_duration_sec = max(1800.0, round(live2.est_duration_sec * 0.55, 1))
        live2.initial_eta_at = live2.started_at + timedelta(seconds=live2.est_duration_sec)
        live2.eta_at = now + timedelta(seconds=live2.remaining_duration_sec)
        cur_lat2, cur_lng2 = _point_along_polyline(
            live2.route_polyline, 45.0, (PLACES["LONG_THANH"][1], PLACES["LONG_THANH"][2])
        )
        live2.last_lat, live2.last_lng = cur_lat2, cur_lng2
        live2.last_position_at = now - timedelta(minutes=2)
        b_live2_a = _add_segment_booking(
            db,
            trip=live2,
            passenger=users["mai.hoang@carpool.vn"],
            seats=2,
            p_key="BEN_THANH",
            d_key="VUNG_TAU",
            pickup_note="Đón cửa Bắc Chợ Bến Thành",
        )
        b_live2_b = _add_segment_booking(
            db,
            trip=live2,
            passenger=users["huy.do@carpool.vn"],
            seats=2,
            p_key="AN_PHU",
            d_key="VUNG_TAU",
            pickup_note="Đón đầu đường dẫn cao tốc nút giao An Phú",
        )
        created_trips.append(live2)
        created_bookings.extend([b_live2_a, b_live2_b])

        # =====================================================================
        # 2. CÁC CHUYẾN SẮP KHỞI HÀNH (OPEN & FULL) - THỂ HIỆN ĐẶT THEO CHẶNG
        # =====================================================================

        # [TIÊU ĐIỂM A] Chuyến minh họa Đặt theo chặng A->B + B->C khác giá & Tái sử dụng ghế
        corridor_trip = _make_trip(
            db,
            driver=users["tuan.tran@carpool.vn"],
            vehicle=vehicles["VF8_TUAN"],
            o_key="TDM",
            d_key="BEN_THANH",
            departure_time=now + timedelta(hours=5),
            total_seats=4,
            price_per_seat=90000,
            auto_accept=True,
            note_text="Xe điện VF8 êm mát, đi Quốc lộ 13 qua Bình Triệu – Landmark 81 về Quận 1. Nhận đón trả linh hoạt dọc tuyến.",
        )
        # Khách 1 đi chặng đầu Thủ Dầu Một -> Bình Triệu (2 ghế)
        b_seg1 = _add_segment_booking(
            db,
            trip=corridor_trip,
            passenger=users["mai.hoang@carpool.vn"],
            seats=2,
            p_key="TDM",
            d_key="BINH_TRIEU",
            pickup_note="Đón tại Ngã sáu Thủ Dầu Một, xuống cầu Bình Triệu",
        )
        # Khách 2 đi chặng cuối Bình Triệu -> Chợ Bến Thành (tận dụng lại đúng 2 ghế vừa trả!)
        b_seg2 = _add_segment_booking(
            db,
            trip=corridor_trip,
            passenger=users["bao.phan@carpool.vn"],
            seats=2,
            p_key="BINH_TRIEU",
            d_key="BEN_THANH",
            pickup_note="Lên xe ngay trạm chờ qua cầu Bình Triệu về Bến Thành",
        )
        # Khách 3 đi xuyên suốt toàn tuyến Thủ Dầu Một -> Chợ Bến Thành (1 ghế)
        b_seg3 = _add_segment_booking(
            db,
            trip=corridor_trip,
            passenger=users["thao.bui@carpool.vn"],
            seats=1,
            p_key="TDM",
            d_key="BEN_THANH",
            pickup_note="Đi trọn tuyến về trung tâm Quận 1",
        )
        created_trips.append(corridor_trip)
        created_bookings.extend([b_seg1, b_seg2, b_seg3])

        # [TIÊU ĐIỂM B] Chuyến có yêu cầu đặt chỗ PENDING chờ tài xế Tuấn duyệt trực tiếp
        pending_demo_trip = _make_trip(
            db,
            driver=users["tuan.tran@carpool.vn"],
            vehicle=vehicles["VF8_TUAN"],
            o_key="VGP",
            d_key="BEN_THANH",
            departure_time=now + timedelta(hours=22),
            total_seats=4,
            price_per_seat=65000,
            auto_accept=False,
            note_text="Sáng đi làm từ Vinhomes Grand Park qua Khu CNC – Xa lộ Hà Nội vào Quận 1.",
        )
        b_pend_ok = _add_segment_booking(
            db,
            trip=pending_demo_trip,
            passenger=users["thao.bui@carpool.vn"],
            seats=1,
            p_key="VGP",
            d_key="BEN_THANH",
            status="CONFIRMED",
            pickup_note="Đón sảnh S5.03 Vinhomes Grand Park",
        )
        b_pend_1 = _add_segment_booking(
            db,
            trip=pending_demo_trip,
            passenger=users["bao.phan@carpool.vn"],
            seats=1,
            p_key="KhuCNC",
            d_key="BEN_THANH",
            status="PENDING",
            expires_at=now + timedelta(hours=14),
            pickup_note="Xin đón cổng Khu Công nghệ cao (chặng ngắn hơn)",
        )
        b_pend_2 = _add_segment_booking(
            db,
            trip=pending_demo_trip,
            passenger=users["mai.hoang@carpool.vn"],
            seats=1,
            p_key="LANDMARK",
            d_key="BEN_THANH",
            status="PENDING",
            expires_at=now + timedelta(hours=14),
            pickup_note="Đón cổng Nguyễn Hữu Cảnh - Landmark 81 về Bến Thành",
        )
        created_trips.append(pending_demo_trip)
        created_bookings.extend([b_pend_ok, b_pend_1, b_pend_2])

        # [TIÊU ĐIỂM C] Chuyến lấp đầy 100% (status = FULL) nhờ ghép nối tiếp 2 chặng trên xe 4 ghế
        full_corridor_trip = _make_trip(
            db,
            driver=users["huong.pham@carpool.vn"],
            vehicle=vehicles["CITY_HUONG"],
            o_key="BIEN_HOA",
            d_key="CRESCENT",
            departure_time=now + timedelta(hours=18),
            total_seats=4,
            price_per_seat=85000,
            auto_accept=True,
            note_text="Tuyến Biên Hòa – Xa lộ Hà Nội – Nút giao An Phú – Phú Mỹ Hưng Quận 7.",
        )
        _add_segment_booking(
            db,
            trip=full_corridor_trip,
            passenger=users["bao.phan@carpool.vn"],
            seats=2,
            p_key="BIEN_HOA",
            d_key="AN_PHU",
            pickup_note="Đi chặng Biên Hòa lên An Phú Thủ Đức",
        )
        _add_segment_booking(
            db,
            trip=full_corridor_trip,
            passenger=users["mai.hoang@carpool.vn"],
            seats=2,
            p_key="AN_PHU",
            d_key="CRESCENT",
            pickup_note="Lên xe tại An Phú đi thẳng Phú Mỹ Hưng Quận 7",
        )
        _add_segment_booking(
            db,
            trip=full_corridor_trip,
            passenger=users["thao.bui@carpool.vn"],
            seats=2,
            p_key="BIEN_HOA",
            d_key="CRESCENT",
            pickup_note="Đi trọn tuyến Biên Hòa - Quận 7",
        )
        created_trips.append(full_corridor_trip)

        # [TIÊU ĐIỂM D] Chuyến Admin đã điều phối (OPEN, is_dispatched=True) -> sẵn sàng demo "Đổi tài xế"
        dispatched_open = _make_trip(
            db,
            driver=users["khoa.dang@carpool.vn"],
            vehicle=vehicles["CARNIVAL_KHOA"],
            o_key="VGP",
            d_key="TSN",
            departure_time=now + timedelta(hours=26),
            total_seats=6,
            price_per_seat=80000,
            auto_accept=True,
            is_dispatched=True,
            dispatched_by_id=admin.id,
            note_text="[Điều phối Trung tâm] Gom khách trục Thủ Đức – Bình Thạnh ra Sân bay Tân Sơn Nhất.",
        )
        _add_segment_booking(
            db,
            trip=dispatched_open,
            passenger=users["huy.do@carpool.vn"],
            seats=2,
            p_key="VGP",
            d_key="TSN",
            pickup_note="Đón cổng chính Vinhomes Grand Park, 2 kiện hành lý",
        )
        _add_segment_booking(
            db,
            trip=dispatched_open,
            passenger=users["mai.hoang@carpool.vn"],
            seats=1,
            p_key="KhuCNC",
            d_key="TSN",
            pickup_note="Đón trạm chờ Khu Công nghệ cao",
        )
        created_trips.append(dispatched_open)

        # [TIÊU ĐIỂM E] Các chuyến OPEN phong phú trên nhiều tuyến đường trong 1 - 6 ngày tới
        extra_open_specs = [
            # (driver_email, veh_code, o_key, d_key, plus_hours, seats, price, auto_accept, note)
            (
                "huong.pham@carpool.vn",
                "CITY_HUONG",
                "LANDMARK",
                "TSN",
                7,
                4,
                55000,
                True,
                "Xe sạch không mùi thuốc, chạy đúng giờ ra ga Quốc nội & Quốc tế.",
            ),
            (
                "nam.le@carpool.vn",
                "CX5_NAM",
                "TSN",
                "DHQG",
                9,
                4,
                70000,
                True,
                "Chiều về từ Sân bay Tân Sơn Nhất theo đại lộ Phạm Văn Đồng về Làng Đại học.",
            ),
            (
                "linh.vo@carpool.vn",
                "VELOZ_LINH",
                "VUNG_TAU",
                "BEN_THANH",
                20,
                6,
                160000,
                True,
                "Xe 7 chỗ rộng rãi từ Bãi Sau Vũng Tàu qua Long Thành – An Phú về Quận 1.",
            ),
            (
                "khoa.dang@carpool.vn",
                "LIMO_KHOA",
                "BEN_THANH",
                "VUNG_TAU",
                46,
                9,
                175000,
                True,
                "Limousine ghế massage rộng rãi đi Vũng Tàu cuối tuần, có thể ghép thêm khách dọc An Phú – Long Thành.",
            ),
            (
                "nam.le@carpool.vn",
                "CX5_NAM",
                "CRESCENT",
                "KhuCNC",
                30,
                4,
                60000,
                False,
                "Đi làm từ Phú Mỹ Hưng Quận 7 qua cầu Phú Mỹ lên Khu Công nghệ cao Thủ Đức.",
            ),
            (
                "huong.pham@carpool.vn",
                "CITY_HUONG",
                "AEON_TAN_PHU",
                "BEN_THANH",
                44,
                4,
                45000,
                True,
                "Tuyến nội đô Tân Phú – Cách Mạng Tháng 8 – Chợ Bến Thành.",
            ),
            (
                "tuan.tran@carpool.vn",
                "VF8_TUAN",
                "BX_MIEN_DONG",
                "TAY_NINH",
                52,
                4,
                145000,
                True,
                "Cuối tuần đi TP. Tây Ninh – Núi Bà Đen, xe điện VF8 chạy êm, cốp rộng.",
            ),
            (
                "linh.vo@carpool.vn",
                "VELOZ_LINH",
                "VSIP1",
                "TSN",
                56,
                6,
                85000,
                True,
                "Đón khách dọc KCN VSIP 1 Thuận An – Quốc lộ 13 vào thẳng Sân bay Tân Sơn Nhất.",
            ),
            (
                "khoa.dang@carpool.vn",
                "LIMO_KHOA",
                "BEN_THANH",
                "DA_LAT",
                76,
                9,
                320000,
                False,
                "Chuyến đêm Limousine Sài Gòn – Bảo Lộc – Đà Lạt, có nhận đón tại An Phú & Biên Hòa.",
            ),
            (
                "khoa.dang@carpool.vn",
                "CARNIVAL_KHOA",
                "TAN_AN",
                "CRESCENT",
                98,
                6,
                95000,
                True,
                "Tuyến TP. Tân An Long An theo cao tốc Trung Lương về Nguyễn Văn Linh Quận 7.",
            ),
        ]

        for d_email, v_code, ok, dk, plus_h, seats, price, auto_acc, note in extra_open_specs:
            tr = _make_trip(
                db,
                driver=users[d_email],
                vehicle=vehicles[v_code],
                o_key=ok,
                d_key=dk,
                departure_time=now + timedelta(hours=plus_h),
                total_seats=seats,
                price_per_seat=price,
                auto_accept=auto_acc,
                note_text=note,
            )
            created_trips.append(tr)
            # Tạo 1 booking mẫu trên vài chuyến để giao diện sinh động
            if ok == "BEN_THANH" and dk == "VUNG_TAU":
                _add_segment_booking(
                    db,
                    trip=tr,
                    passenger=users["thao.bui@carpool.vn"],
                    seats=2,
                    p_key="AN_PHU",
                    d_key="VUNG_TAU",
                    pickup_note="Đón tại Nút giao An Phú đi Vũng Tàu",
                )
            elif ok == "BEN_THANH" and dk == "DA_LAT":
                _add_segment_booking(
                    db,
                    trip=tr,
                    passenger=users["mai.hoang@carpool.vn"],
                    seats=2,
                    p_key="BEN_THANH",
                    d_key="BAO_LOC",
                    pickup_note="Đi chặng Sài Gòn – Bảo Lộc (giá chặng thấp hơn đi hết Đà Lạt)",
                )

        # =====================================================================
        # 3. YÊU CẦU TÌM XE MỞ (RIDE REQUESTS) CHO TRUNG TÂM ĐIỀU PHỐI ADMIN
        # =====================================================================
        settings = SettingsService.all(db)
        request_specs = [
            # Cụm 3 yêu cầu cùng hành lang Thủ Đức/Bình Thạnh -> Sân bay TSN sáng mai (dễ gộp chung 1 xe!)
            (
                "thao.bui@carpool.vn",
                "DHQG",
                "TSN",
                25,
                27,
                1,
                "SHARED",
                "Cần ra sân bay kịp chuyến bay 09:30 sáng, có 1 balo nhỏ.",
            ),
            (
                "bao.phan@carpool.vn",
                "KhuCNC",
                "TSN",
                25,
                27,
                2,
                "SHARED",
                "2 đồng nghiệp đi công tác Hà Nội từ Khu CNC Thủ Đức ra Ga Quốc nội.",
            ),
            (
                "huy.do@carpool.vn",
                "BINH_TRIEU",
                "TSN",
                25.5,
                27.5,
                1,
                "SHARED",
                "Đón dọc Phạm Văn Đồng (Ngã tư Bình Triệu) ghép chuyến ra sân bay.",
            ),
            # Cụm 2 yêu cầu tuyến Vũng Tàu cuối tuần (có thể gộp mới hoặc ghép vào chuyến Limousine đang mở!)
            (
                "mai.hoang@carpool.vn",
                "BEN_THANH",
                "VUNG_TAU",
                45.5,
                47.5,
                2,
                "SHARED",
                "2 khách nữ cần xe êm đi Bãi Sau Vũng Tàu nghỉ cuối tuần.",
            ),
            (
                "bao.phan@carpool.vn",
                "LONG_THANH",
                "VUNG_TAU",
                46,
                48.5,
                2,
                "SHARED",
                "Đón tại Ngã ba Long Thành đi tiếp xuống Bãi Sau Vũng Tàu (chặng ngắn).",
            ),
            # 1 yêu cầu Bình Dương -> Quận 1
            (
                "thao.bui@carpool.vn",
                "VSIP1",
                "BEN_THANH",
                28,
                30,
                1,
                "SHARED",
                "Đi họp đối tác tại trung tâm Quận 1 buổi chiều.",
            ),
            # 1 yêu cầu BAO NGUYÊN CHUYẾN RIÊNG (CHARTER)
            (
                "mai.hoang@carpool.vn",
                "CRESCENT",
                "VUNG_TAU",
                49,
                51,
                5,
                "CHARTER",
                "Bao nguyên chuyến xe 7 chỗ cho gia đình có người lớn tuổi & 4 vali, đón tận sảnh Phú Mỹ Hưng.",
            ),
        ]

        for u_email, ok, dk, h_from, h_to, seats, mode, note in request_specs:
            o_name, o_lat, o_lng = PLACES[ok]
            d_name, d_lat, d_lng = PLACES[dk]
            dep_f = now + timedelta(hours=h_from)
            dep_t = now + timedelta(hours=h_to)
            q = SegmentPricingService.quote_standalone_request(
                db,
                origin_lat=o_lat,
                origin_lng=o_lng,
                dest_lat=d_lat,
                dest_lng=d_lng,
                seats=seats,
                booking_mode=mode,
                departure_time=dep_f,
            )
            rr = RideRequest(
                user_id=users[u_email].id,
                origin_name=o_name,
                origin_lat=o_lat,
                origin_lng=o_lng,
                dest_name=d_name,
                dest_lat=d_lat,
                dest_lng=d_lng,
                depart_from=dep_f,
                depart_to=dep_t,
                seats=seats,
                booking_mode=mode,
                distance_km=float(q["distance_km"]),
                estimated_price=float(q["estimated_price"]),
                note=f"{note} {DEMO_TAG}",
                status="OPEN",
                created_at=now - timedelta(minutes=35),
            )
            db.add(rr)
            created_requests.append(rr)

        # =====================================================================
        # 4. LỊCH SỬ CHUYẾN ĐÃ HOÀN THÀNH TRONG 15 NGÀY GẦN ĐÂY (CHO BÁO CÁO & KPI TÀI XẾ)
        # =====================================================================
        driver_Comments = [
            "Tài xế chạy rất êm, đón đúng giờ và hỗ trợ xếp hành lý nhiệt tình!",
            "Xe sạch sẽ, mát mẻ, tính giá theo đúng chặng mình đi nên rất tiết kiệm.",
            "Bác tài lịch sự, thông thuộc đường nên tránh được đoạn kẹt xe giờ cao điểm.",
            "Chuyến đi được hệ thống điều phối nhanh, tài xế gọi xác nhận ngay sau 2 phút.",
            "Trải nghiệm đi ghép văn minh, đúng lộ trình, chắc chắn sẽ đặt lại tuần sau.",
            "Đặt bao nguyên chuyến cho gia đình cực kỳ hài lòng, xe rộng và chạy an toàn.",
        ]
        pax_Comments = [
            "Hành khách đúng giờ, lịch sự và thân thiện suốt chuyến đi.",
            "Khách đứng sẵn ở điểm đón dọc đường nên không mất thời gian chờ.",
            "Thanh toán nhanh gọn, giao tiếp vui vẻ văn minh.",
        ]

        recent_history_specs = [
            # (days_ago, driver_email, veh_code, ok, dk, seats_cap, price, dispatched, mode, paid, on_time, pax_bookings)
            (1, "tuan.tran@carpool.vn", "VF8_TUAN", "VGP", "BEN_THANH", 4, 65000, False, "SHARED", True, True, [("mai.hoang@carpool.vn", 1, "VGP", "LANDMARK"), ("bao.phan@carpool.vn", 2, "KhuCNC", "BEN_THANH")]),
            (1, "khoa.dang@carpool.vn", "CARNIVAL_KHOA", "BEN_THANH", "VUNG_TAU", 6, 160000, True, "CHARTER", True, True, [("mai.hoang@carpool.vn", 6, "BEN_THANH", "VUNG_TAU")]),
            (2, "nam.le@carpool.vn", "CX5_NAM", "DHQG", "TSN", 4, 75000, True, "SHARED", True, True, [("thao.bui@carpool.vn", 1, "DHQG", "TSN"), ("bao.phan@carpool.vn", 2, "BINH_TRIEU", "TSN")]),
            (2, "huong.pham@carpool.vn", "CITY_HUONG", "BIEN_HOA", "LANDMARK", 4, 80000, False, "SHARED", False, True, [("huy.do@carpool.vn", 2, "BIEN_HOA", "LANDMARK")]),
            (3, "linh.vo@carpool.vn", "VELOZ_LINH", "TDM", "TSN", 6, 95000, True, "SHARED", True, True, [("thao.bui@carpool.vn", 2, "TDM", "TSN"), ("mai.hoang@carpool.vn", 2, "VSIP1", "TSN")]),
            (3, "minh.nguyen@carpool.vn", "XPANDER_MINH", "VSIP1", "BEN_THANH", 6, 85000, False, "SHARED", True, False, [("bao.phan@carpool.vn", 2, "VSIP1", "BINH_TRIEU"), ("mai.hoang@carpool.vn", 2, "BINH_TRIEU", "BEN_THANH")]),
            (4, "khoa.dang@carpool.vn", "LIMO_KHOA", "BEN_THANH", "DA_LAT", 9, 320000, True, "SHARED", True, True, [("thao.bui@carpool.vn", 2, "BEN_THANH", "BAO_LOC"), ("huy.do@carpool.vn", 3, "AN_PHU", "DA_LAT")]),
            (4, "tuan.tran@carpool.vn", "VF8_TUAN", "TDM", "BEN_THANH", 4, 90000, False, "SHARED", False, True, [("bao.phan@carpool.vn", 2, "TDM", "BEN_THANH")]),
            (5, "nam.le@carpool.vn", "CX5_NAM", "CRESCENT", "KhuCNC", 4, 60000, False, "SHARED", True, True, [("mai.hoang@carpool.vn", 2, "CRESCENT", "AN_PHU"), ("thao.bui@carpool.vn", 1, "CRESCENT", "KhuCNC")]),
            (6, "huong.pham@carpool.vn", "CITY_HUONG", "LANDMARK", "TSN", 4, 55000, True, "SHARED", True, True, [("bao.phan@carpool.vn", 2, "LANDMARK", "TSN"), ("mai.hoang@carpool.vn", 1, "LANDMARK", "TSN")]),
            (7, "linh.vo@carpool.vn", "VELOZ_LINH", "VUNG_TAU", "BEN_THANH", 6, 160000, False, "SHARED", True, True, [("huy.do@carpool.vn", 3, "VUNG_TAU", "AN_PHU"), ("thao.bui@carpool.vn", 2, "VUNG_TAU", "BEN_THANH")]),
            (8, "khoa.dang@carpool.vn", "CARNIVAL_KHOA", "TSN", "VUNG_TAU", 6, 180000, True, "CHARTER", False, True, [("bao.phan@carpool.vn", 6, "TSN", "VUNG_TAU")]),
            (9, "minh.nguyen@carpool.vn", "XPANDER_MINH", "BX_MIEN_DONG", "TAY_NINH", 6, 150000, False, "SHARED", True, True, [("thao.bui@carpool.vn", 2, "BX_MIEN_DONG", "TAY_NINH"), ("huy.do@carpool.vn", 2, "BX_MIEN_DONG", "TAY_NINH")]),
            (10, "tuan.tran@carpool.vn", "VF8_TUAN", "VGP", "TSN", 4, 80000, True, "SHARED", True, True, [("mai.hoang@carpool.vn", 2, "VGP", "TSN"), ("bao.phan@carpool.vn", 1, "KhuCNC", "TSN")]),
            (12, "khoa.dang@carpool.vn", "LIMO_KHOA", "DA_LAT", "BEN_THANH", 9, 320000, False, "SHARED", True, True, [("mai.hoang@carpool.vn", 3, "DA_LAT", "BEN_THANH"), ("thao.bui@carpool.vn", 2, "BAO_LOC", "BEN_THANH")]),
            (14, "linh.vo@carpool.vn", "VELOZ_LINH", "TAN_AN", "CRESCENT", 6, 95000, True, "SHARED", True, False, [("bao.phan@carpool.vn", 3, "TAN_AN", "CRESCENT")]),
        ]

        for idx, (
            days_ago,
            d_email,
            v_code,
            ok,
            dk,
            cap,
            price,
            is_disp,
            b_mode,
            paid,
            on_time,
            pax_list,
        ) in enumerate(recent_history_specs):
            dep_dt = now - timedelta(days=days_ago, hours=(idx % 5) + 2)
            hist_t = _make_trip(
                db,
                driver=users[d_email],
                vehicle=vehicles[v_code],
                o_key=ok,
                d_key=dk,
                departure_time=dep_dt,
                total_seats=cap,
                price_per_seat=price,
                auto_accept=True,
                status="COMPLETED",
                is_dispatched=is_disp,
                dispatched_by_id=admin.id if is_disp else None,
                note_text="Chuyến xe hoàn thành đúng lộ trình.",
            )
            hist_t.started_at = dep_dt + timedelta(minutes=2)
            delay_sec = 180 if on_time else 1500  # >15 phút để có tỷ lệ trễ giờ chân thực ở vài chuyến
            hist_t.initial_eta_at = hist_t.started_at + timedelta(seconds=hist_t.est_duration_sec)
            hist_t.arrived_at = hist_t.initial_eta_at + timedelta(seconds=delay_sec)
            hist_t.eta_at = hist_t.arrived_at
            hist_t.progress_pct = 100.0
            created_trips.append(hist_t)

            for p_idx, (p_email, p_seats, pk, dropk) in enumerate(pax_list):
                bk = _add_segment_booking(
                    db,
                    trip=hist_t,
                    passenger=users[p_email],
                    seats=p_seats,
                    p_key=pk,
                    d_key=dropk,
                    booking_mode=b_mode,
                    status="COMPLETED",
                    is_paid=paid,
                    paid_at=(hist_t.arrived_at + timedelta(minutes=5)) if paid else None,
                    created_at=dep_dt - timedelta(hours=6),
                )
                created_bookings.append(bk)

                # Đánh giá 2 chiều Hành khách <-> Tài xế
                score_drv = 5 if (idx + p_idx) % 4 != 3 else 4
                db.add(
                    Review(
                        trip_id=hist_t.id,
                        booking_id=bk.id,
                        reviewer_id=users[p_email].id,
                        reviewee_id=users[d_email].id,
                        reviewer_role="PASSENGER",
                        rating=score_drv,
                        comment=driver_Comments[(idx + p_idx) % len(driver_Comments)],
                        created_at=hist_t.arrived_at + timedelta(minutes=25),
                    )
                )
                db.add(
                    Review(
                        trip_id=hist_t.id,
                        booking_id=bk.id,
                        reviewer_id=users[d_email].id,
                        reviewee_id=users[p_email].id,
                        reviewer_role="DRIVER",
                        rating=5,
                        comment=pax_Comments[(idx + p_idx) % len(pax_Comments)],
                        created_at=hist_t.arrived_at + timedelta(minutes=40),
                    )
                )

        db.flush()

        # =====================================================================
        # 5. TIN NHẮN HỘI THOẠI 1-1 & THÔNG BÁO MỚI NHẤT
        # =====================================================================
        chat_Threads = [
            (
                live1,
                users["bao.phan@carpool.vn"],
                [
                    (users["bao.phan@carpool.vn"], "Anh Nam ơi, em đứng sẵn trước sảnh GigaMall Bình Triệu rồi ạ, em mặc áo sơ mi xanh.", -12, True),
                    (users["nam.le@carpool.vn"], "Ok Bảo nhé, anh vừa qua cầu vượt Linh Xuân, khoảng 4 phút nữa xe Mazda CX-5 đỏ tới đón em!", -3, False),
                ],
            ),
            (
                corridor_trip,
                users["mai.hoang@carpool.vn"],
                [
                    (users["mai.hoang@carpool.vn"], "Anh Tuấn ơi em đặt 2 ghế chặng Thủ Dầu Một xuống cầu Bình Triệu, hệ thống đã tính giá theo chặng rồi ạ.", -45, True),
                    (users["tuan.tran@carpool.vn"], "Chào Mai, anh xác nhận nhé! Xuống Bình Triệu xong anh đón thêm khách chặng vào Quận 1 rất tiện.", -30, True),
                ],
            ),
            (
                pending_demo_trip,
                users["bao.phan@carpool.vn"],
                [
                    (users["bao.phan@carpool.vn"], "Anh Tuấn ơi em vừa gửi yêu cầu đi ghép từ cổng Khu Công nghệ cao vào Bến Thành sáng mai, anh duyệt giúp em nhé!", -15, False),
                ],
            ),
        ]

        for tr_obj, pax_u, msgs in chat_Threads:
            drv_u = db.query(User).filter(User.id == tr_obj.driver_id).first()
            conv = Conversation(
                trip_id=tr_obj.id,
                passenger_id=pax_u.id,
                driver_id=drv_u.id,
                created_at=now + timedelta(minutes=msgs[0][2]),
                last_message_at=now + timedelta(minutes=msgs[-1][2]),
            )
            db.add(conv)
            db.flush()
            for sender_u, text_msg, offset_m, read_flag in msgs:
                recv_u = drv_u if sender_u.id == pax_u.id else pax_u
                sent_dt = now + timedelta(minutes=offset_m)
                db.add(
                    Message(
                        conversation_id=conv.id,
                        trip_id=tr_obj.id,
                        sender_id=sender_u.id,
                        receiver_id=recv_u.id,
                        content=text_msg,
                        is_read=read_flag,
                        read_at=sent_dt + timedelta(minutes=1) if read_flag else None,
                        sent_at=sent_dt,
                    )
                )

        # Thông báo nổi bật cho Admin, Tài xế và Hành khách
        notifs = [
            (
                admin.id,
                "DISPATCH_QUEUE",
                "Có 7 yêu cầu đặt chuyến mới chờ điều phối",
                f"3 yêu cầu cùng tuyến Sân bay TSN và 1 yêu cầu Bao nguyên chuyến đi Vũng Tàu đang chờ gộp chuyến. {DEMO_TAG}",
                "/admin",
            ),
            (
                admin.id,
                "VEHICLE_VERIFY",
                "Phương tiện mới chờ xác minh biển số",
                f"Tài xế Đỗ Quang Huy vừa đăng ký xe VinFast VF6 Promax (49K1-357277). {DEMO_TAG}",
                "/admin",
            ),
            (
                users["tuan.tran@carpool.vn"].id,
                "BOOKING_REQUEST",
                "2 yêu cầu đặt chỗ theo chặng đang chờ duyệt",
                f"Phan Quốc Bảo và Hoàng Ngọc Mai xin đặt chặng ngắn trên chuyến Vinhomes Grand Park -> Quận 1. {DEMO_TAG}",
                "/bookings",
            ),
            (
                users["khoa.dang@carpool.vn"].id,
                "TRIP_DISPATCHED",
                "Quản trị viên vừa giao chuyến điều phối mới",
                f"Bạn được phân công phụ trách chuyến Vinhomes Grand Park -> Sân bay Tân Sơn Nhất (Kia Carnival). {DEMO_TAG}",
                "/bookings",
            ),
            (
                users["bao.phan@carpool.vn"].id,
                "TRIP_STARTED",
                "Tài xế Lê Hoàng Nam đang trên đường đón bạn",
                f"Xe Mazda CX-5 (51H-912.34) dự kiến tới điểm đón Ngã tư Bình Triệu sau 4 phút. {DEMO_TAG}",
                "/bookings",
            ),
        ]
        for uid, ntype, title, body, link in notifs:
            db.add(
                Notification(
                    user_id=uid,
                    type=ntype,
                    title=title,
                    body=body,
                    link=link,
                    is_read=False,
                    created_at=now - timedelta(minutes=8),
                )
            )

        db.commit()
        _recompute_all_user_ratings(db)

        summary = {
            "users": db.query(User).count(),
            "vehicles": db.query(Vehicle).count(),
            "trips_total": db.query(Trip).count(),
            "trips_in_progress": db.query(Trip).filter(Trip.status == "IN_PROGRESS").count(),
            "trips_open": db.query(Trip).filter(Trip.status == "OPEN").count(),
            "trips_full": db.query(Trip).filter(Trip.status == "FULL").count(),
            "trips_dispatched": db.query(Trip).filter(Trip.is_dispatched == True).count(),
            "bookings_total": db.query(Booking).count(),
            "bookings_pending": db.query(Booking).filter(Booking.status == "PENDING").count(),
            "bookings_confirmed": db.query(Booking).filter(Booking.status == "CONFIRMED").count(),
            "ride_requests_open": db.query(RideRequest).filter(RideRequest.status == "OPEN").count(),
            "reviews": db.query(Review).count(),
            "conversations": db.query(Conversation).count(),
        }
        return summary
    finally:
        db.close()


def export_snapshot_json(target_path: Optional[Path] = None) -> Path:
    """Xuất toàn bộ 10 bảng hiện tại ra initial_data.json để đồng bộ khi triển khai Render/Docker mới."""
    out_path = target_path or (Path(__file__).resolve().parent.parent / "initial_data.json")
    tables = [
        ("app_settings", AppSetting),
        ("users", User),
        ("vehicles", Vehicle),
        ("trips", Trip),
        ("bookings", Booking),
        ("conversations", Conversation),
        ("messages", Message),
        ("reviews", Review),
        ("notifications", Notification),
        ("ride_requests", RideRequest),
    ]
    db = SessionLocal()
    try:
        payload = {}
        for name, model in tables:
            rows = []
            q = db.query(model)
            if hasattr(model, "id"):
                q = q.order_by(model.id.asc())
            for obj in q.all():
                item = {}
                for col in model.__table__.columns:
                    val = getattr(obj, col.name)
                    if isinstance(val, datetime):
                        item[col.name] = {"__dt__": val.isoformat()}
                    else:
                        item[col.name] = val
                rows.append(item)
            payload[name] = rows
        out_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        return out_path
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Nạp dữ liệu mẫu toàn diện cho hệ thống XeChung")
    parser.add_argument("--export-snapshot", action="store_true", help="Xuất đồng thời ra app/initial_data.json")
    args = parser.parse_args()
    stats = seed_demo_data()
    print("DEMO_SEED_OK:", json.dumps(stats, ensure_ascii=False))
    if args.export_snapshot:
        snap = export_snapshot_json()
        print("SNAPSHOT_EXPORTED:", snap)
