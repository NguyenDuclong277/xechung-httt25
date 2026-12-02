"""Lớp định tuyến thay được nhà cung cấp (Strategy): OSRM (mặc định, miễn phí), Google Routes, đường thẳng dự phòng."""
import logging
import threading
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence, Tuple

import httpx

from app.core import config
from app.core.geo import LatLng, encode_polyline, haversine_km

log = logging.getLogger("routing")


@dataclass
class RouteStep:
    instruction: str
    distance_m: float
    duration_sec: float
    name: str = ""


@dataclass
class RouteResult:
    distance_m: float
    duration_sec: float
    polyline: str
    summary: str = ""
    steps: List[RouteStep] = field(default_factory=list)
    provider: str = ""


# ---------- Việt hóa chỉ dẫn rẽ ----------
_MODIFIER_VI = {
    "left": "trái", "right": "phải", "slight left": "chếch sang trái", "slight right": "chếch sang phải",
    "sharp left": "ngoặt gấp sang trái", "sharp right": "ngoặt gấp sang phải", "uturn": "quay đầu", "straight": "thẳng",
}


def vi_instruction(maneuver_type: str, modifier: str, name: str, exit_no: Optional[int] = None) -> str:
    road = f" vào {name}" if name else ""
    mod = _MODIFIER_VI.get(modifier or "", "")
    if maneuver_type == "depart":
        return f"Xuất phát{(' trên ' + name) if name else ''}"
    if maneuver_type == "arrive":
        return "Đã đến nơi" + (f" ({mod.replace('trái', 'bên trái').replace('phải', 'bên phải')})" if mod in ("trái", "phải") else "")
    if maneuver_type in ("roundabout", "rotary", "roundabout turn"):
        return f"Vào vòng xoay{(', ra lối ' + str(exit_no)) if exit_no else ''}{road}"
    if maneuver_type in ("exit roundabout", "exit rotary"):
        return f"Ra khỏi vòng xoay{road}"
    if maneuver_type in ("on ramp", "off ramp"):
        return ("Lên đường dẫn" if maneuver_type == "on ramp" else "Xuống đường dẫn") + road
    if maneuver_type == "merge":
        return f"Nhập làn{road}"
    if maneuver_type == "fork":
        return f"Đi theo nhánh {mod or 'phù hợp'}{road}"
    if maneuver_type == "end of road":
        return f"Cuối đường, rẽ {mod or 'theo hướng dẫn'}{road}"
    if maneuver_type in ("continue", "new name") or modifier == "straight":
        return f"Đi thẳng{(' trên ' + name) if name else ''}"
    if mod:
        return f"Rẽ {mod}{road}" if "quay" not in mod else f"Quay đầu{road}"
    return f"Tiếp tục{road}"


class RoutingProvider(ABC):
    name = "base"
    has_live_traffic = False

    @abstractmethod
    def route(self, coords: Sequence[LatLng], alternatives: bool) -> List[RouteResult]:
        ...


class OsrmProvider(RoutingProvider):
    name = "osrm"

    def route(self, coords: Sequence[LatLng], alternatives: bool) -> List[RouteResult]:
        path = ";".join(f"{lng:.6f},{lat:.6f}" for lat, lng in coords)
        params = {
            "overview": "full", "geometries": "polyline", "steps": "true",
            "alternatives": "3" if (alternatives and len(coords) == 2) else "false",
        }
        r = httpx.get(
            f"{config.OSRM_BASE_URL}/route/v1/driving/{path}",
            params=params, headers={"User-Agent": config.HTTP_USER_AGENT}, timeout=12,
        )
        r.raise_for_status()
        data = r.json()
        if data.get("code") != "Ok":
            raise RuntimeError(f"OSRM: {data.get('code')}")
        results: List[RouteResult] = []
        for rt in data["routes"]:
            steps: List[RouteStep] = []
            names: List[str] = []
            for leg in rt.get("legs", []):
                if leg.get("summary"):
                    names.append(leg["summary"])
                for st in leg.get("steps", []):
                    man = st.get("maneuver", {})
                    steps.append(RouteStep(
                        instruction=vi_instruction(man.get("type", ""), man.get("modifier", ""), st.get("name", ""), man.get("exit")),
                        distance_m=float(st.get("distance", 0)), duration_sec=float(st.get("duration", 0)), name=st.get("name", ""),
                    ))
            results.append(RouteResult(
                distance_m=float(rt["distance"]), duration_sec=float(rt["duration"]), polyline=rt["geometry"],
                summary=", ".join(dict.fromkeys(n for n in " ".join(names).split(", ") if n))[:120] or "Tuyến đường",
                steps=steps, provider=self.name,
            ))
        return results


class GoogleRoutesProvider(RoutingProvider):
    """Google Routes API (computeRoutes) có tính kẹt xe. LƯU Ý: chưa được kiểm thử vì cần khóa API + thẻ thanh toán.
    Khi dùng Google, theo điều khoản nên hiển thị trên bản đồ Google (chưa tích hợp ở Frontend)."""
    name = "google"
    has_live_traffic = True

    def route(self, coords: Sequence[LatLng], alternatives: bool) -> List[RouteResult]:
        def loc(p: LatLng):
            return {"location": {"latLng": {"latitude": p[0], "longitude": p[1]}}}
        body = {
            "origin": loc(coords[0]), "destination": loc(coords[-1]), "travelMode": "DRIVE",
            "routingPreference": "TRAFFIC_AWARE", "languageCode": "vi-VN", "units": "METRIC",
        }
        if len(coords) > 2:
            body["intermediates"] = [loc(p) for p in coords[1:-1]]
        elif alternatives:
            body["computeAlternativeRoutes"] = True
        mask = ("routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.description,"
                "routes.legs.duration,routes.legs.steps.navigationInstruction,routes.legs.steps.distanceMeters,"
                "routes.legs.steps.staticDuration")
        r = httpx.post(
            "https://routes.googleapis.com/directions/v2:computeRoutes", json=body, timeout=12,
            headers={"X-Goog-Api-Key": config.GOOGLE_MAPS_API_KEY, "X-Goog-FieldMask": mask},
        )
        r.raise_for_status()
        out: List[RouteResult] = []
        for rt in r.json().get("routes", []):
            steps = []
            for leg in rt.get("legs", []):
                for st in leg.get("steps", []):
                    steps.append(RouteStep(
                        instruction=st.get("navigationInstruction", {}).get("instructions", "Tiếp tục"),
                        distance_m=float(st.get("distanceMeters", 0)),
                        duration_sec=float(str(st.get("staticDuration", "0s")).rstrip("s")),
                    ))
            out.append(RouteResult(
                distance_m=float(rt.get("distanceMeters", 0)), duration_sec=float(str(rt.get("duration", "0s")).rstrip("s")),
                polyline=rt["polyline"]["encodedPolyline"], summary=rt.get("description", "Tuyến đường"),
                steps=steps, provider=self.name,
            ))
        return out


class StraightLineProvider(RoutingProvider):
    """Dự phòng khi dịch vụ định tuyến không khả dụng: đường thẳng, tốc độ trung bình 28 km/h."""
    name = "straight"

    def route(self, coords: Sequence[LatLng], alternatives: bool) -> List[RouteResult]:
        pts: List[LatLng] = []
        legs: List[float] = []
        total_km = 0.0
        for a, b in zip(coords[:-1], coords[1:]):
            d = haversine_km(a[0], a[1], b[0], b[1]) * 1.3
            total_km += d
            legs.append(d / 28.0 * 3600)
            for k in range(0, 21):
                pts.append((a[0] + (b[0] - a[0]) * k / 20, a[1] + (b[1] - a[1]) * k / 20))
        return [RouteResult(
            distance_m=total_km * 1000, duration_sec=sum(legs), polyline=encode_polyline(pts),
            summary="Đường thẳng (ước tính, chưa có dữ liệu đường bộ)", provider=self.name,
            steps=[RouteStep("Đi theo hướng đến điểm đến", total_km * 1000, sum(legs))],
        )]


class RoutingService:
    """Điều phối nhà cung cấp, bộ nhớ đệm và phương án dự phòng."""
    _cache: Dict[str, Tuple[float, str, List[RouteResult]]] = {}
    _lock = threading.Lock()
    _TTL = 3600.0

    @classmethod
    def provider(cls) -> RoutingProvider:
        if config.ROUTING_PROVIDER == "google" and config.GOOGLE_MAPS_API_KEY:
            return GoogleRoutesProvider()
        if config.ROUTING_PROVIDER == "straight":
            return StraightLineProvider()
        return OsrmProvider()

    @classmethod
    def get_routes(cls, coords: Sequence[LatLng], alternatives: bool = False) -> Tuple[RoutingProvider, List[RouteResult]]:
        prov = cls.provider()
        key = f"{prov.name}|{int(alternatives)}|" + ";".join(f"{a:.5f},{b:.5f}" for a, b in coords)
        now = time.time()
        with cls._lock:
            hit = cls._cache.get(key)
            if hit and now - hit[0] < cls._TTL:
                return prov, hit[2]
        try:
            routes = prov.route(coords, alternatives)
            if not routes:
                raise RuntimeError("Không có tuyến")
        except Exception as exc:  # mạng lỗi, quá hạn mức, ngoài vùng phủ...
            log.warning("Định tuyến %s lỗi (%s) -> dùng đường thẳng", prov.name, exc)
            prov = StraightLineProvider()
            routes = prov.route(coords, alternatives)
        else:
            with cls._lock:
                cls._cache[key] = (now, prov.name, routes)
                if len(cls._cache) > 500:
                    cls._cache.pop(next(iter(cls._cache)))
        return prov, routes

    @classmethod
    def traffic_note(cls, prov: RoutingProvider) -> str:
        if prov.has_live_traffic:
            return "Thời gian di chuyển có tính tình trạng giao thông."
        if prov.name == "straight":
            return "Không kết nối được dịch vụ bản đồ: đang dùng ước tính đường thẳng, độ chính xác thấp."
        return "Ước tính theo dữ liệu đường bộ và hệ số giờ cao điểm, chưa gồm kẹt xe thực tế."
