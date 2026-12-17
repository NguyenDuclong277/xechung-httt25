"""Cấu hình chung, tiện ích thời gian (UTC lưu trữ, giờ Việt Nam hiển thị) và tham số nghiệp vụ mặc định."""
import os
from datetime import date, datetime, timedelta, timezone
from typing import Dict, Tuple

VN_TZ = timezone(timedelta(hours=7))  # Asia/Ho_Chi_Minh (không có DST)

# ---- Nhà cung cấp định tuyến / địa chỉ (đổi bằng biến môi trường) ----
ROUTING_PROVIDER = os.getenv("ROUTING_PROVIDER", "osrm").lower()  # osrm | google | straight
OSRM_BASE_URL = os.getenv("OSRM_BASE_URL", "https://router.project-osrm.org")
GOOGLE_MAPS_API_KEY = os.getenv("GOOGLE_MAPS_API_KEY", "")
PHOTON_URL = os.getenv("PHOTON_URL", "https://photon.komoot.io/api/")
NOMINATIM_URL = os.getenv("NOMINATIM_URL", "https://nominatim.openstreetmap.org")
HTTP_USER_AGENT = "CarPoolHTTT25/1.0 (university course project)"


def utcnow() -> datetime:
    """Thời điểm hiện tại theo UTC, không kèm tzinfo (cách lưu trong SQL Server)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def to_vn(dt: datetime) -> datetime:
    """Đổi datetime UTC (naive) sang giờ Việt Nam (aware)."""
    return dt.replace(tzinfo=timezone.utc).astimezone(VN_TZ)


def fmt_vn(dt: datetime, with_date: bool = False) -> str:
    local = to_vn(dt)
    return local.strftime("%H:%M %d/%m/%Y") if with_date else local.strftime("%H:%M")


def vn_day_bounds_utc(d: date) -> Tuple[datetime, datetime]:
    """[00:00, 24:00) của ngày giờ VN, đổi sang UTC naive."""
    start = datetime(d.year, d.month, d.day, tzinfo=VN_TZ).astimezone(timezone.utc).replace(tzinfo=None)
    return start, start + timedelta(days=1)


def iso_utc(dt: datetime | None) -> str | None:
    """Chuỗi ISO 8601 kết thúc bằng Z để trình duyệt hiểu đúng UTC."""
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")


# ---- Tham số nghiệp vụ mặc định (Admin có thể chỉnh trong bảng app_settings) ----
# key: (giá trị mặc định, nhãn tiếng Việt, đơn vị, min, max)
SETTING_DEFS: Dict[str, Tuple[float, str, str, float, float]] = {
    "traffic_factor_offpeak": (1.15, "Hệ số thời gian di chuyển (giờ thường)", "x", 1.0, 3.0),
    "traffic_factor_peak": (1.5, "Hệ số thời gian di chuyển (giờ cao điểm)", "x", 1.0, 4.0),
    "peak_morning_start": (7, "Cao điểm sáng: bắt đầu", "giờ", 0, 23),
    "peak_morning_end": (9, "Cao điểm sáng: kết thúc", "giờ", 0, 24),
    "peak_evening_start": (16, "Cao điểm chiều: bắt đầu", "giờ", 0, 23),
    "peak_evening_end": (19, "Cao điểm chiều: kết thúc", "giờ", 0, 24),
    "fuel_cost_per_km": (2500, "Chi phí tự lái ước tính / km (xăng, hao mòn)", "đ/km", 0, 50000),
    "co2_kg_per_km": (0.12, "Hệ số CO₂ tránh được / ghế-km (tham khảo)", "kg/km", 0, 2),
    "min_lead_minutes": (30, "Đăng chuyến phải trước giờ đi tối thiểu", "phút", 0, 1440),
    "start_window_minutes": (180, "Cho phép bấm Bắt đầu sớm tối đa", "phút", 0, 1440),
    "trip_expire_grace_minutes": (60, "Quá giờ đi bao lâu thì chuyến chưa chạy tự hết hạn", "phút", 0, 1440),
    "booking_expiry_hours": (12, "Hạn phản hồi yêu cầu đặt chỗ", "giờ", 0.25, 168),
    "late_cancel_hours": (2, "Hủy sát giờ (tính vào tỷ lệ hủy) nếu < số giờ này", "giờ", 0, 72),
    "on_time_tolerance_min": (10, "Sai lệch được coi là đúng giờ", "phút", 0, 120),
    "max_pickup_detour_km": (5, "Điểm đón/trả tối đa cách lộ trình", "km", 0.1, 50),
    "search_default_radius_km": (3, "Bán kính tìm kiếm mặc định", "km", 0.5, 30),
    "chat_readonly_days": (7, "Hội thoại chỉ đọc sau khi chuyến kết thúc", "ngày", 0, 365),
    "inquiry_message_limit": (3, "Số tin hỏi trước khi đặt chỗ (tới khi tài xế trả lời)", "tin", 1, 20),
    "base_fare_vnd": (15000, "Phí mở cửa cơ bản mỗi lượt đặt theo chặng", "đ", 0, 200000),
    "fare_per_km_vnd": (1500, "Đơn giá chuẩn theo km (đi ghép theo lộ trình)", "đ/km", 100, 50000),
    "charter_multiplier": (2.8, "Hệ số nhân khi khách đặt Bao nguyên chuyến", "x", 1.0, 10.0),
}

JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "carpooling-httt25-super-secret-jwt-key-2026")
