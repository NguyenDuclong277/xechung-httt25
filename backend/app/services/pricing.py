"""Động cơ tính giá động theo chặng km thực tế (A->C khác giá B->C) và quản lý chỗ trống theo từng đoạn đường."""
from datetime import datetime
from typing import Dict, List, Optional, Tuple

from fastapi import HTTPException

from app.core.geo import decode_polyline, haversine_km, nearest_vertex
from app.models.entities import Booking, Trip
from app.services.routing import RoutingService
from app.services.settings_service import SettingsService


def _round_vnd(amount: float) -> float:
    """Làm tròn tiền Việt Nam đến hàng 1.000đ (tối thiểu 0đ)."""
    if amount <= 0:
        return 0.0
    if amount < 1000:
        return float(round(amount))
    return float(int(round(amount / 1000.0)) * 1000)


class SegmentPricingService:
    @staticmethod
    def measure_segment_on_trip(
        trip: Trip,
        pickup_lat: Optional[float],
        pickup_lng: Optional[float],
        dropoff_lat: Optional[float],
        dropoff_lng: Optional[float],
    ) -> Dict[str, float]:
        """
        Đo vị trí điểm đón - điểm trả dọc theo lộ trình chuyến xe (0% -> 100%)
        và tính chính xác số km chặng thực tế của riêng hành khách đó.
        """
        p_lat = pickup_lat if pickup_lat is not None else trip.origin_lat
        p_lng = pickup_lng if pickup_lng is not None else trip.origin_lng
        d_lat = dropoff_lat if dropoff_lat is not None else trip.dest_lat
        d_lng = dropoff_lng if dropoff_lng is not None else trip.dest_lng

        trip_km = max(float(trip.distance_km or 0.0), 0.5)

        # Kiểm tra nhanh nếu trùng khít điểm đầu & điểm cuối của chuyến gốc
        if (
            haversine_km(p_lat, p_lng, trip.origin_lat, trip.origin_lng) <= 0.25
            and haversine_km(d_lat, d_lng, trip.dest_lat, trip.dest_lng) <= 0.25
        ):
            return {
                "start_pct": 0.0,
                "end_pct": 100.0,
                "ratio": 1.0,
                "segment_km": round(trip_km, 2),
                "trip_km": round(trip_km, 2),
            }

        if haversine_km(p_lat, p_lng, d_lat, d_lng) < 0.25:
            raise HTTPException(400, "Điểm đón và điểm trả quá gần nhau (tối thiểu 250m)")

        pts = decode_polyline(trip.route_polyline or "")
        if len(pts) >= 2:
            cum_km: List[float] = [0.0]
            for k in range(1, len(pts)):
                step_d = haversine_km(pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1])
                cum_km.append(cum_km[-1] + step_d)
            poly_total = max(cum_km[-1], 0.5)

            i, _ = nearest_vertex(pts, p_lat, p_lng)
            j, _ = nearest_vertex(pts, d_lat, d_lng)
            if j < i:
                raise HTTPException(
                    400,
                    "Điểm trả nằm ngược chiều di chuyển so với điểm đón trên lộ trình chuyến xe",
                )
            start_pct = round((cum_km[i] / poly_total) * 100.0, 2)
            end_pct = round((cum_km[j] / poly_total) * 100.0, 2)
            if end_pct <= start_pct:
                end_pct = min(100.0, round(start_pct + max(5.0, (haversine_km(p_lat, p_lng, d_lat, d_lng) / trip_km) * 100.0), 2))
                if end_pct <= start_pct:
                    start_pct = max(0.0, round(end_pct - 5.0, 2))
        else:
            # Dự phòng chiếu lên trục thẳng Origin -> Dest khi không có polyline
            vx = trip.dest_lat - trip.origin_lat
            vy = trip.dest_lng - trip.origin_lng
            denom = vx * vx + vy * vy
            if denom <= 1e-12:
                start_pct, end_pct = 0.0, 100.0
            else:
                t1 = ((p_lat - trip.origin_lat) * vx + (p_lng - trip.origin_lng) * vy) / denom
                t2 = ((d_lat - trip.origin_lat) * vx + (d_lng - trip.origin_lng) * vy) / denom
                if t2 < t1 - 0.02:
                    raise HTTPException(
                        400,
                        "Điểm trả nằm ngược chiều di chuyển so với điểm đón trên lộ trình chuyến xe",
                    )
                start_pct = round(min(95.0, max(0.0, t1 * 100.0)), 2)
                end_pct = round(min(100.0, max(start_pct + 5.0, t2 * 100.0)), 2)

        # Gộp sát mút đầu (<= 3%) về 0% và sát mút cuối (>= 97%) về 100% để ghép chặng nối tiếp khít nhau
        if start_pct <= 3.0:
            start_pct = 0.0
        if end_pct >= 97.0:
            end_pct = 100.0

        ratio = min(1.0, max(0.05, (end_pct - start_pct) / 100.0))
        segment_km = round(max(0.5, trip_km * ratio), 2)
        return {
            "start_pct": start_pct,
            "end_pct": end_pct,
            "ratio": round(ratio, 4),
            "segment_km": segment_km,
            "trip_km": round(trip_km, 2),
        }

    @staticmethod
    def calculate_trip_booking_fare(
        trip: Trip,
        segment_km: float,
        ratio: float,
        seats: int,
        booking_mode: str,
        settings: Dict[str, float],
    ) -> Dict[str, float]:
        """
        Tính giá cho khách trên một chuyến xe cụ thể:
        - SHARED (Đi ghép): Đi trọn tuyến giữ nguyên giá/ghế của chuyến; đi chặng ngắn hơn tính theo
          phí mở cửa cơ bản + tỷ lệ quãng đường thực tế -> đảm bảo B->C rẻ hơn A->C công bằng.
        - CHARTER (Bao nguyên chuyến theo lộ trình khách chọn): Bao trọn không gian xe trên đoạn đó.
        """
        mode = (booking_mode or "SHARED").upper()
        full_seat_price = float(trip.price_per_seat or 0.0)
        base_cfg = float(settings.get("base_fare_vnd", 15000.0))
        per_km_cfg = float(settings.get("fare_per_km_vnd", 1500.0))
        charter_mult = float(settings.get("charter_multiplier", 2.8))

        if full_seat_price <= 0:
            # Nếu chuyến để giá 0đ (chuyến điều phối tự tính theo bảng giá chuẩn hệ thống)
            unit_shared = _round_vnd(base_cfg + segment_km * per_km_cfg)
            full_ref = _round_vnd(base_cfg + max(trip.distance_km or segment_km, segment_km) * per_km_cfg)
        elif ratio >= 0.96:
            unit_shared = float(round(full_seat_price, 0))
            full_ref = unit_shared
        else:
            # Phí mở cửa không vượt quá 20% giá trọn tuyến để các chặng ngắn luôn giảm giá rõ rệt
            effective_base = min(base_cfg, full_seat_price * 0.20)
            raw_unit = effective_base + (full_seat_price - effective_base) * ratio
            unit_shared = _round_vnd(raw_unit)
            if full_seat_price >= 5000 and unit_shared >= full_seat_price:
                unit_shared = max(1000.0, _round_vnd(full_seat_price * ratio))
            full_ref = float(round(full_seat_price, 0))

        if mode == "CHARTER":
            # Bao nguyên chuyến trên chặng của khách: tính theo sức chứa chuyến có chiết khấu bao xe (~85% tổng ghế hoặc hệ số cấu hình)
            seat_factor = max(1.5, min(float(max(trip.total_seats, 2)) * 0.85, charter_mult * max(trip.total_seats / 4.0, 1.0)))
            total_price = _round_vnd(unit_shared * seat_factor)
            unit_price = total_price
            full_compare = _round_vnd(full_ref * seat_factor)
        else:
            unit_price = unit_shared
            total_price = float(round(unit_price * max(1, seats), 0))
            full_compare = float(round(full_ref * max(1, seats), 0))

        discount_vs_full = max(0.0, full_compare - total_price)
        return {
            "unit_price": unit_price,
            "total_price": total_price,
            "full_route_compare_price": full_compare,
            "saved_vs_full_route": discount_vs_full,
        }

    @staticmethod
    def _active_confirmed_intervals(
        trip: Trip, exclude_booking_id: Optional[int] = None
    ) -> List[Tuple[float, float, int, str]]:
        intervals: List[Tuple[float, float, int, str]] = []
        for b in getattr(trip, "bookings", []) or []:
            if exclude_booking_id is not None and b.id == exclude_booking_id:
                continue
            if b.status != "CONFIRMED":
                continue
            s = float(b.route_start_pct if b.route_start_pct is not None else 0.0)
            e = float(b.route_end_pct if b.route_end_pct is not None else 100.0)
            if e <= s:
                s, e = 0.0, 100.0
            mode = (b.booking_mode or "SHARED").upper()
            used = trip.total_seats if mode == "CHARTER" else int(b.seats_booked or 1)
            intervals.append((s, e, used, mode))
        return intervals

    @staticmethod
    def available_seats_for_segment(
        trip: Trip,
        start_pct: float,
        end_pct: float,
        booking_mode: str = "SHARED",
        exclude_booking_id: Optional[int] = None,
    ) -> int:
        """
        Số chỗ còn trống thực tế trên đoạn [start_pct, end_pct).
        - Nếu khách 1 đi A->B (0%..45%) thì trên đoạn B->C (45%..100%) chỗ đó hoàn toàn trống!
        - Nếu đặt CHARTER (Bao nguyên chuyến): đoạn đó không được có khách ghép nào khác đang ngồi.
        """
        s = max(0.0, min(99.0, float(start_pct)))
        e = max(s + 1.0, min(100.0, float(end_pct)))
        intervals = SegmentPricingService._active_confirmed_intervals(trip, exclude_booking_id)

        overlapping = [iv for iv in intervals if max(s, iv[0]) < min(e, iv[1])]
        if not overlapping:
            return int(trip.total_seats)

        if (booking_mode or "SHARED").upper() == "CHARTER":
            return 0
        if any(iv[3] == "CHARTER" for iv in overlapping):
            return 0

        cuts = sorted({s, e} | {max(s, min(e, iv[0])) for iv in overlapping} | {max(s, min(e, iv[1])) for iv in overlapping})
        peak_used = 0
        for idx in range(len(cuts) - 1):
            mid = (cuts[idx] + cuts[idx + 1]) / 2.0
            used_here = sum(iv[2] for iv in overlapping if iv[0] <= mid < iv[1])
            if used_here > peak_used:
                peak_used = used_here

        return max(0, int(trip.total_seats) - peak_used)

    @staticmethod
    def sync_trip_capacity_state(trip: Trip) -> None:
        """
        Đồng bộ lại trip.available_seats và trip.status (OPEN <-> FULL) theo tập booking CONFIRMED hiện tại:
        - Nếu mọi đoạn dọc tuyến [0, 100) đều đã kín hết ghế (min_used >= total_seats) -> available_seats = 0, status = FULL.
        - Nếu vẫn còn ít nhất 1 đoạn đường còn chỗ trống -> available_seats = số ghế trống lớn nhất trên các đoạn còn mở, status = OPEN.
        """
        intervals = SegmentPricingService._active_confirmed_intervals(trip)
        if not intervals:
            trip.available_seats = int(trip.total_seats)
            if trip.status == "FULL":
                trip.status = "OPEN"
            return

        cuts = sorted({0.0, 100.0} | {max(0.0, min(100.0, iv[0])) for iv in intervals} | {max(0.0, min(100.0, iv[1])) for iv in intervals})
        min_used = int(trip.total_seats)
        for idx in range(len(cuts) - 1):
            if cuts[idx + 1] - cuts[idx] < 1.0:
                continue
            mid = (cuts[idx] + cuts[idx + 1]) / 2.0
            used_here = sum(iv[2] for iv in intervals if iv[0] <= mid < iv[1])
            if used_here < min_used:
                min_used = used_here

        free_any_segment = max(0, int(trip.total_seats) - min_used)
        trip.available_seats = free_any_segment
        if trip.status in ("OPEN", "FULL"):
            trip.status = "FULL" if free_any_segment == 0 else "OPEN"

    @staticmethod
    def quote_standalone_request(
        db,
        origin_lat: float,
        origin_lng: float,
        dest_lat: float,
        dest_lng: float,
        seats: int,
        booking_mode: str,
        departure_time: Optional[datetime] = None,
    ) -> Dict[str, object]:
        """Báo giá tự động khi hành khách đặt chuyến trực tiếp theo Điểm đón -> Điểm trả riêng."""
        if haversine_km(origin_lat, origin_lng, dest_lat, dest_lng) < 0.3:
            raise HTTPException(400, "Điểm đón và điểm đến quá gần nhau (tối thiểu 300m)")

        settings = SettingsService.all(db)
        prov, routes = RoutingService.get_routes([(origin_lat, origin_lng), (dest_lat, dest_lng)], alternatives=False)
        rt = routes[0]
        dist_km = round(max(rt.distance_m / 1000.0, 0.5), 2)
        factor = 1.0 if prov.has_live_traffic else SettingsService.traffic_factor(settings, departure_time or datetime.utcnow())
        est_sec = round(rt.duration_sec * factor, 1)

        base_cfg = float(settings.get("base_fare_vnd", 15000.0))
        per_km_cfg = float(settings.get("fare_per_km_vnd", 1500.0))
        charter_mult = float(settings.get("charter_multiplier", 2.8))

        mode = (booking_mode or "SHARED").upper()
        unit_shared = _round_vnd(base_cfg + dist_km * per_km_cfg)
        if mode == "CHARTER":
            est_price = _round_vnd(unit_shared * max(2.0, charter_mult))
            unit_price = est_price
        else:
            unit_price = unit_shared
            est_price = float(round(unit_shared * max(1, seats), 0))

        return {
            "booking_mode": mode,
            "seats": max(1, seats),
            "distance_km": dist_km,
            "est_duration_sec": est_sec,
            "polyline": rt.polyline,
            "unit_price": unit_price,
            "estimated_price": est_price,
            "base_fare_vnd": base_cfg,
            "fare_per_km_vnd": per_km_cfg,
        }
