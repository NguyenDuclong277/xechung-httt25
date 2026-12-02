"""Dịch vụ tìm địa chỉ: Photon (gợi ý khi gõ) và Nominatim (địa chỉ ngược, giới hạn 1 yêu cầu/giây)."""
import logging
import threading
import time
from typing import Dict, List, Tuple

import httpx

from app.core import config
from app.core.geo import haversine_km
from app.schemas.dto import PlaceOut

log = logging.getLogger("geocoding")
HEADERS = {"User-Agent": config.HTTP_USER_AGENT}
# Khung tìm kiếm: TP.HCM + Bình Dương + Đồng Nai + Long An + Bà Rịa - Vũng Tàu + Tây Ninh
BBOX = (105.5, 10.0, 107.6, 11.8)  # minLon, minLat, maxLon, maxLat

KNOWN_LANDMARKS = [
    ("Chợ Bến Thành, Quận 1, TP.HCM", 10.7725, 106.6980),
    ("Sân bay Tân Sơn Nhất (Ga Quốc nội), Tân Bình, TP.HCM", 10.8185, 106.6588),
    ("Vinhomes Central Park - Landmark 81, Bình Thạnh, TP.HCM", 10.7950, 106.7218),
    ("Khu Công nghệ cao TP.HCM, TP. Thủ Đức, TP.HCM", 10.8551, 106.7855),
    ("Khu đô thị ĐHQG TP.HCM, TP. Thủ Đức, TP.HCM", 10.8700, 106.8030),
    ("Crescent Mall - Phú Mỹ Hưng, Quận 7, TP.HCM", 10.7289, 106.7192),
    ("Vinhomes Grand Park, TP. Thủ Đức, TP.HCM", 10.8431, 106.8399),
    ("Aeon Mall Tân Phú Celadon, Tân Phú, TP.HCM", 10.8015, 106.6177),
    ("Bến xe Miền Đông Mới, TP. Thủ Đức, TP.HCM", 10.8794, 106.8143),
    ("Trung tâm TP. Thủ Dầu Một, Bình Dương", 10.9804, 106.6519),
    ("KCN VSIP 1, Thuận An, Bình Dương", 10.9165, 106.7186),
    ("Quảng trường Tỉnh Đồng Nai, TP. Biên Hòa, Đồng Nai", 10.9460, 106.8240),
    ("Trung tâm TP. Tân An, Long An", 10.5359, 106.4136),
    ("Bãi Sau - Thùy Vân, TP. Vũng Tàu, Bà Rịa - Vũng Tàu", 10.3360, 107.0933),
    ("Trung tâm TP. Tây Ninh, Tỉnh Tây Ninh", 11.3100, 106.0983),
]


class GeocodingService:
    _search_cache: Dict[str, Tuple[float, List[PlaceOut]]] = {}
    _reverse_cache: Dict[str, str] = {}
    _nominatim_lock = threading.Lock()
    _last_nominatim = 0.0

    @staticmethod
    def _label_from_photon(p: dict) -> str:
        street = " ".join(x for x in (p.get("housenumber"), p.get("street")) if x)
        parts = [p.get("name"), street, p.get("district") or p.get("locality"), p.get("city") or p.get("county"), p.get("state")]
        seen, out = set(), []
        for part in parts:
            if part and part not in seen:
                seen.add(part)
                out.append(part)
        return ", ".join(out)

    @classmethod
    def search(cls, q: str) -> List[PlaceOut]:
        key = q.strip().lower()
        hit = cls._search_cache.get(key)
        if hit and time.time() - hit[0] < 600:
            return hit[1]
        results: List[PlaceOut] = []
        try:
            r = httpx.get(
                config.PHOTON_URL,
                params={"q": q, "limit": 8, "lat": 10.78, "lon": 106.70, "bbox": ",".join(map(str, BBOX))},
                headers=HEADERS, timeout=8,
            )
            r.raise_for_status()
            for f in r.json().get("features", []):
                props = f.get("properties", {})
                if props.get("countrycode") not in (None, "VN"):
                    continue
                lng, lat = f["geometry"]["coordinates"]
                label = cls._label_from_photon(props)
                if label:
                    results.append(PlaceOut(label=label, lat=lat, lng=lng, kind=props.get("osm_value", "")))
        except Exception as exc:
            log.warning("Photon lỗi: %s", exc)
        cls._search_cache[key] = (time.time(), results)
        if len(cls._search_cache) > 300:
            cls._search_cache.pop(next(iter(cls._search_cache)))
        return results

    @classmethod
    def reverse(cls, lat: float, lng: float) -> str:
        key = f"{lat:.4f},{lng:.4f}"
        if key in cls._reverse_cache:
            return cls._reverse_cache[key]
        for lm_name, lm_lat, lm_lng in KNOWN_LANDMARKS:
            if haversine_km(lat, lng, lm_lat, lm_lng) <= 0.3:
                cls._reverse_cache[key] = lm_name
                return lm_name
        fallback = f"Vị trí đã chọn ({lat:.4f}, {lng:.4f})"
        with cls._nominatim_lock:
            wait = 1.1 - (time.time() - cls._last_nominatim)
            if wait > 0:
                time.sleep(wait)
            try:
                r = httpx.get(
                    f"{config.NOMINATIM_URL}/reverse",
                    params={"format": "jsonv2", "lat": lat, "lon": lng, "zoom": 17, "addressdetails": 1, "accept-language": "vi"},
                    headers=HEADERS, timeout=8,
                )
                r.raise_for_status()
                addr = r.json().get("address", {})
                parts = [
                    addr.get("amenity") or addr.get("building") or addr.get("shop") or addr.get("tourism"),
                    " ".join(x for x in (addr.get("house_number"), addr.get("road")) if x),
                    addr.get("quarter") or addr.get("suburb") or addr.get("neighbourhood"),
                    addr.get("city_district") or addr.get("county"),
                    addr.get("city") or addr.get("town") or addr.get("state"),
                ]
                label = ", ".join(dict.fromkeys(p for p in parts if p)) or fallback
            except Exception as exc:
                log.warning("Nominatim lỗi: %s", exc)
                label = fallback
            finally:
                cls._last_nominatim = time.time()
        if label != fallback:
            cls._reverse_cache[key] = label
        return label
