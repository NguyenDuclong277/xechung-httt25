"""Tiện ích hình học: khoảng cách, mã hóa/giải mã polyline, chuẩn hóa văn bản tiếng Việt."""
import math
import re
import unicodedata
from typing import List, Optional, Sequence, Tuple

LatLng = Tuple[float, float]
EARTH_R_KM = 6371.0088


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_R_KM * math.asin(min(1.0, math.sqrt(a)))


def decode_polyline(encoded: str, precision: int = 5) -> List[LatLng]:
    """Giải mã Encoded Polyline Algorithm (Google/OSRM, độ chính xác 5)."""
    if not encoded:
        return []
    factor = 10 ** precision
    coords: List[LatLng] = []
    index = lat = lng = 0
    n = len(encoded)
    while index < n:
        for axis in (0, 1):
            shift = result = 0
            while True:
                b = ord(encoded[index]) - 63
                index += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            delta = ~(result >> 1) if result & 1 else result >> 1
            if axis == 0:
                lat += delta
            else:
                lng += delta
        coords.append((lat / factor, lng / factor))
    return coords


def encode_polyline(points: Sequence[LatLng], precision: int = 5) -> str:
    factor = 10 ** precision
    out = []
    prev_lat = prev_lng = 0
    for lat, lng in points:
        ilat, ilng = int(round(lat * factor)), int(round(lng * factor))
        for v in (ilat - prev_lat, ilng - prev_lng):
            v = ~(v << 1) if v < 0 else v << 1
            while v >= 0x20:
                out.append(chr((0x20 | (v & 0x1F)) + 63))
                v >>= 5
            out.append(chr(v + 63))
        prev_lat, prev_lng = ilat, ilng
    return "".join(out)


def nearest_vertex(points: Sequence[LatLng], lat: float, lng: float, start: int = 0) -> Tuple[int, float]:
    """Đỉnh polyline gần điểm (lat,lng) nhất, trả về (chỉ số, khoảng cách km)."""
    best_i, best_d = start, float("inf")
    for i in range(start, len(points)):
        d = haversine_km(lat, lng, points[i][0], points[i][1])
        if d < best_d:
            best_i, best_d = i, d
    return best_i, best_d


def polyline_match(points: Sequence[LatLng], pick: LatLng, drop: LatLng, radius_km: float) -> Optional[Tuple[float, float]]:
    """Điểm đón nằm trong 'hành lang' radius_km quanh tuyến và điểm trả nằm SAU điểm đón.

    Trả về (khoảng cách đón→tuyến, khoảng cách trả→tuyến) hoặc None nếu không khớp.
    """
    if len(points) < 2:
        return None
    i, d_pick = nearest_vertex(points, pick[0], pick[1])
    if d_pick > radius_km:
        return None
    j, d_drop = nearest_vertex(points, drop[0], drop[1], start=i)
    if d_drop > radius_km or j <= i:
        return None
    return d_pick, d_drop


def normalize_text(s: Optional[str]) -> str:
    """Bỏ dấu tiếng Việt, hạ chữ thường, gộp khoảng trắng (đ -> d). Dùng cho tìm kiếm không dấu."""
    if not s:
        return ""
    s = s.replace("đ", "d").replace("Đ", "D")
    s = unicodedata.normalize("NFD", s)
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    s = re.sub(r"[^\w\s]", " ", s.lower())
    return re.sub(r"\s+", " ", s).strip()
