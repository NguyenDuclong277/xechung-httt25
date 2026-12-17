"""Dịch vụ Trung tâm Điều phối Tài xế (Admin Dispatch Center):
- Theo dõi đội ngũ tài xế (rảnh / đang chạy / tạm nghỉ), đơn đặt chuyến chờ ghép và chuyến đang mở.
- Gom 1 hoặc nhiều đơn đặt chuyến cùng chiều -> Tạo chuyến mới & Chỉ định Tài xế chạy.
- Ghép đơn đặt chuyến của khách vào một chuyến xe đang mở sẵn (tính giá đúng theo km chặng của khách).
- Đổi Tài xế & Phương tiện khác cho chuyến xe khi có sự cố (Reassign Driver).
"""
from datetime import timedelta
from typing import Any, Dict, List

from fastapi import HTTPException
from sqlalchemy.orm import Session, joinedload

from app.core.config import fmt_vn, iso_utc, utcnow
from app.core.geo import decode_polyline, haversine_km, normalize_text, polyline_match
from app.models.entities import (
    ACTIVE_BOOKING_STATUSES,
    ACTIVE_TRIP_STATUSES,
    Booking,
    Conversation,
    RideRequest,
    Trip,
    User,
    Vehicle,
)
from app.schemas.dto import (
    DispatchAssignRequestIn,
    DispatchCreateTripIn,
    DispatchReassignDriverIn,
)
from app.services.bookings import BookingController
from app.services.chat_and_requests import ChatService
from app.services.expiry import ExpiryService
from app.services.notifications import NotificationService
from app.services.pricing import SegmentPricingService
from app.services.settings_service import SettingsService
from app.services.trips import TripController

ALERT_PREFIX_DISPATCH = "[THÔNG BÁO HÀNH TRÌNH · ĐIỀU PHỐI CHUYẾN XE]"


class DispatchController:
    @staticmethod
    def _match_open_trips_for_request(
        rr: RideRequest, open_trips: List[Trip], detour_km: float
    ) -> List[Dict[str, Any]]:
        matches: List[Dict[str, Any]] = []
        mode = (rr.booking_mode or "SHARED").upper()
        for t in open_trips:
            if t.driver_id == rr.user_id:
                continue
            # Khung giờ chuyến nằm gần khoảng khách muốn đi (mở rộng đệm 2 giờ hai đầu để Admin linh hoạt ghép)
            if t.departure_time < rr.depart_from - timedelta(hours=2) or t.departure_time > rr.depart_to + timedelta(hours=2):
                continue

            d1 = haversine_km(rr.origin_lat, rr.origin_lng, t.origin_lat, t.origin_lng)
            d2 = haversine_km(rr.dest_lat, rr.dest_lng, t.dest_lat, t.dest_lng)
            is_match = d1 <= detour_km and d2 <= detour_km
            if not is_match:
                pts = decode_polyline(t.route_polyline or "")
                is_match = polyline_match(pts, (rr.origin_lat, rr.origin_lng), (rr.dest_lat, rr.dest_lng), detour_km) is not None
            if not is_match:
                continue

            try:
                seg = SegmentPricingService.measure_segment_on_trip(
                    t, rr.origin_lat, rr.origin_lng, rr.dest_lat, rr.dest_lng
                )
            except HTTPException:
                continue

            avail = SegmentPricingService.available_seats_for_segment(
                t, seg["start_pct"], seg["end_pct"], booking_mode=mode
            )
            needed = t.total_seats if mode == "CHARTER" else rr.seats
            if avail < needed:
                continue

            matches.append({
                "trip_id": t.id,
                "driver_name": t.driver.full_name if t.driver else "",
                "vehicle_label": f"{t.vehicle.brand} {t.vehicle.model} ({t.vehicle.license_plate})" if t.vehicle else "",
                "origin_name": t.origin_name,
                "dest_name": t.dest_name,
                "departure_time": iso_utc(t.departure_time),
                "available_on_segment": avail,
                "segment_km": seg["segment_km"],
            })
        return matches[:5]

    @staticmethod
    def get_overview(db: Session) -> Dict[str, Any]:
        ExpiryService.sweep(db)
        settings = SettingsService.all(db)
        now = utcnow()
        detour_km = max(float(settings.get("max_pickup_detour_km", 5.0)), 5.0)

        # 1. Toàn bộ chuyến đang hoạt động
        active_trips = (
            db.query(Trip)
            .options(
                joinedload(Trip.driver),
                joinedload(Trip.vehicle),
                joinedload(Trip.bookings).joinedload(Booking.passenger),
            )
            .filter(Trip.status.in_(ACTIVE_TRIP_STATUSES))
            .order_by(Trip.departure_time.asc())
            .all()
        )
        future_open_trips = [t for t in active_trips if t.status in ("OPEN", "FULL") and t.departure_time > now]

        # 2. Đơn đặt chuyến chờ điều phối
        open_requests = (
            db.query(RideRequest)
            .options(joinedload(RideRequest.user))
            .filter(RideRequest.status == "OPEN", RideRequest.depart_to > now)
            .order_by(RideRequest.depart_from.asc())
            .all()
        )
        requests_out = []
        for rr in open_requests:
            requests_out.append({
                "id": rr.id,
                "user_id": rr.user_id,
                "passenger_name": rr.user.full_name if rr.user else "Hành khách",
                "passenger_phone": rr.user.phone if rr.user else "",
                "origin_name": rr.origin_name,
                "origin_lat": rr.origin_lat,
                "origin_lng": rr.origin_lng,
                "dest_name": rr.dest_name,
                "dest_lat": rr.dest_lat,
                "dest_lng": rr.dest_lng,
                "depart_from": iso_utc(rr.depart_from),
                "depart_to": iso_utc(rr.depart_to),
                "seats": rr.seats,
                "booking_mode": rr.booking_mode or "SHARED",
                "distance_km": rr.distance_km or 0.0,
                "estimated_price": rr.estimated_price or 0.0,
                "note": rr.note,
                "created_at": iso_utc(rr.created_at),
                "suggested_trips": DispatchController._match_open_trips_for_request(rr, future_open_trips, detour_km),
            })

        # 3. Đội ngũ Tài xế (mọi tài khoản đang hoạt động có đăng ký phương tiện)
        driver_users = (
            db.query(User)
            .options(joinedload(User.vehicles))
            .filter(User.is_active == True)  # noqa: E712
            .order_by(User.rating_avg.desc(), User.id.asc())
            .all()
        )
        active_by_driver: Dict[int, List[Trip]] = {}
        for t in active_trips:
            active_by_driver.setdefault(t.driver_id, []).append(t)

        drivers_out = []
        for u in driver_users:
            if not u.vehicles:
                continue
            d_trips = active_by_driver.get(u.id, [])
            in_prog = any(t.status == "IN_PROGRESS" for t in d_trips)
            if in_prog:
                live_state = "ON_TRIP"
            elif (u.driver_status or "AVAILABLE") == "BUSY":
                live_state = "BUSY"
            else:
                live_state = "AVAILABLE"

            drivers_out.append({
                "id": u.id,
                "full_name": u.full_name,
                "phone": u.phone,
                "email": u.email,
                "department": u.department,
                "rating_avg": u.rating_avg,
                "rating_count": u.rating_count,
                "driver_status": u.driver_status or "AVAILABLE",
                "live_state": live_state,  # AVAILABLE | ON_TRIP | BUSY
                "active_trips_count": len(d_trips),
                "vehicles": [
                    {
                        "id": v.id,
                        "license_plate": v.license_plate,
                        "brand": v.brand,
                        "model": v.model,
                        "color": v.color,
                        "seat_capacity": v.seat_capacity,
                        "max_shared_seats": v.max_shared_seats,
                        "is_verified": v.is_verified,
                    }
                    for v in u.vehicles
                ],
            })

        # 4. Chuyến xe đang hoạt động kèm hành khách & chặng
        trips_out = []
        for t in active_trips:
            b_items = []
            for b in t.bookings:
                if b.status not in ("PENDING", "CONFIRMED"):
                    continue
                b_items.append({
                    "id": b.id,
                    "passenger_id": b.passenger_id,
                    "passenger_name": b.passenger.full_name if b.passenger else "",
                    "passenger_phone": b.passenger.phone if b.passenger else "",
                    "pickup_name": b.pickup_name or t.origin_name,
                    "dropoff_name": b.dropoff_name or t.dest_name,
                    "segment_km": b.segment_km or t.distance_km,
                    "booking_mode": b.booking_mode or "SHARED",
                    "seats_booked": b.seats_booked,
                    "total_price": b.total_price,
                    "status": b.status,
                })
            trips_out.append({
                "id": t.id,
                "driver_id": t.driver_id,
                "driver_name": t.driver.full_name if t.driver else "",
                "driver_phone": t.driver.phone if t.driver else "",
                "vehicle_id": t.vehicle_id,
                "vehicle_label": f"{t.vehicle.brand} {t.vehicle.model} · {t.vehicle.license_plate}" if t.vehicle else "",
                "origin_name": t.origin_name,
                "dest_name": t.dest_name,
                "departure_time": iso_utc(t.departure_time),
                "distance_km": t.distance_km,
                "total_seats": t.total_seats,
                "available_seats": t.available_seats,
                "price_per_seat": t.price_per_seat,
                "status": t.status,
                "is_dispatched": bool(t.is_dispatched),
                "bookings": b_items,
            })

        return {
            "summary": {
                "pending_requests_count": len(requests_out),
                "available_drivers_count": sum(1 for d in drivers_out if d["live_state"] == "AVAILABLE"),
                "on_trip_drivers_count": sum(1 for d in drivers_out if d["live_state"] == "ON_TRIP"),
                "active_trips_count": len(trips_out),
            },
            "pending_requests": requests_out,
            "drivers": drivers_out,
            "active_trips": trips_out,
        }

    @staticmethod
    def dispatch_new_trip(db: Session, admin: User, payload: DispatchCreateTripIn) -> Dict[str, Any]:
        """Gom 1 hoặc nhiều đơn đặt chuyến cùng tuyến -> Tạo chuyến mới và chỉ định Tài xế thực hiện."""
        settings = SettingsService.all(db)
        now = utcnow()

        driver = db.query(User).filter(User.id == payload.driver_id, User.is_active == True).first()  # noqa: E712
        if not driver:
            raise HTTPException(404, "Không tìm thấy tài xế hợp lệ hoặc tài khoản đang bị khóa")

        vehicle = db.query(Vehicle).filter(Vehicle.id == payload.vehicle_id, Vehicle.driver_id == driver.id).first()
        if not vehicle:
            raise HTTPException(400, "Phương tiện không thuộc sở hữu của tài xế được chọn")

        req_ids = list(dict.fromkeys(payload.request_ids))
        requests = (
            db.query(RideRequest)
            .options(joinedload(RideRequest.user))
            .filter(RideRequest.id.in_(req_ids))
            .all()
        )
        if len(requests) != len(req_ids):
            raise HTTPException(404, "Một số đơn đặt chuyến không tồn tại")

        for rr in requests:
            if rr.status != "OPEN":
                raise HTTPException(400, f"Đơn #{rr.id} không còn ở trạng thái chờ điều phối ({rr.status})")
            if rr.user_id == driver.id:
                raise HTTPException(400, f"Tài xế {driver.full_name} chính là người tạo đơn #{rr.id}, vui lòng chọn tài xế khác")

        has_charter = any((rr.booking_mode or "SHARED").upper() == "CHARTER" for rr in requests)
        if has_charter and len(requests) > 1:
            raise HTTPException(400, "Đơn đặt Bao nguyên chuyến phải được điều phối thành 1 chuyến riêng biệt, không ghép chung khách khác")

        # Sắp xếp các đơn để chọn điểm xuất phát bao quát nhất và điểm kết thúc xa nhất
        requests.sort(key=lambda r: r.depart_from)
        primary = requests[0]
        farthest = max(
            requests,
            key=lambda r: haversine_km(primary.origin_lat, primary.origin_lng, r.dest_lat, r.dest_lng),
        )

        dep_time = payload.departure_time or max(primary.depart_from, now + timedelta(minutes=15))
        if dep_time <= now:
            dep_time = now + timedelta(minutes=15)

        if haversine_km(primary.origin_lat, primary.origin_lng, farthest.dest_lat, farthest.dest_lng) < 0.3:
            raise HTTPException(400, "Lộ trình điều phối quá ngắn hoặc các điểm trùng nhau")

        route_info = TripController._compute_route_fields(
            db,
            primary.origin_lat,
            primary.origin_lng,
            farthest.dest_lat,
            farthest.dest_lng,
            dep_time,
            0,
        )
        TripController._check_driver_overlap(db, driver.id, dep_time, route_info["est_duration_sec"])

        total_seats = vehicle.max_shared_seats
        if total_seats <= 0:
            raise HTTPException(400, "Xe được chọn không có ghế hành khách hợp lệ")

        base_cfg = float(settings.get("base_fare_vnd", 15000.0))
        per_km_cfg = float(settings.get("fare_per_km_vnd", 1500.0))
        full_ref_price = float(int(round((base_cfg + route_info["distance_km"] * per_km_cfg) / 1000.0)) * 1000)

        trip = Trip(
            driver_id=driver.id,
            vehicle_id=vehicle.id,
            origin_name=primary.origin_name,
            origin_lat=primary.origin_lat,
            origin_lng=primary.origin_lng,
            dest_name=farthest.dest_name,
            dest_lat=farthest.dest_lat,
            dest_lng=farthest.dest_lng,
            origin_norm=normalize_text(primary.origin_name),
            dest_norm=normalize_text(farthest.dest_name),
            departure_time=dep_time,
            total_seats=total_seats,
            available_seats=total_seats,
            price_per_seat=full_ref_price,
            auto_accept=True,
            is_dispatched=True,
            dispatched_by_id=admin.id,
            notes=payload.notes or f"Chuyến xe do Quản trị viên ({admin.full_name}) điều phối",
            status="OPEN",
            **route_info,
        )
        db.add(trip)
        db.flush()
        db.refresh(trip)

        created_bookings: List[Booking] = []
        for rr in requests:
            mode = (rr.booking_mode or "SHARED").upper()
            seg = SegmentPricingService.measure_segment_on_trip(
                trip, rr.origin_lat, rr.origin_lng, rr.dest_lat, rr.dest_lng
            )
            avail = SegmentPricingService.available_seats_for_segment(
                trip, seg["start_pct"], seg["end_pct"], booking_mode=mode
            )
            needed = total_seats if mode == "CHARTER" else rr.seats
            if avail < needed:
                raise HTTPException(
                    400,
                    f"Xe {vehicle.license_plate} ({total_seats} chỗ khách) không đủ chỗ trên đoạn của đơn #{rr.id} (cần {needed}, còn {avail})",
                )
            fare = SegmentPricingService.calculate_trip_booking_fare(
                trip, seg["segment_km"], seg["ratio"], rr.seats, mode, settings
            )
            bk = Booking(
                trip_id=trip.id,
                passenger_id=rr.user_id,
                seats_booked=needed,
                total_price=fare["total_price"],
                booking_mode=mode,
                segment_km=seg["segment_km"],
                route_start_pct=seg["start_pct"],
                route_end_pct=seg["end_pct"],
                pickup_name=rr.origin_name,
                pickup_lat=rr.origin_lat,
                pickup_lng=rr.origin_lng,
                dropoff_name=rr.dest_name,
                dropoff_lat=rr.dest_lat,
                dropoff_lng=rr.dest_lng,
                pickup_note=rr.note,
                status="CONFIRMED",
                confirmed_at=now,
            )
            db.add(bk)
            rr.status = "DISPATCHED"
            rr.assigned_trip_id = trip.id
            db.flush()
            db.refresh(trip)
            created_bookings.append(bk)

        SegmentPricingService.sync_trip_capacity_state(trip)
        db.commit()

        # Phát thông báo & tạo hội thoại chat 1-1 cho Tài xế và từng Hành khách
        NotificationService.notify(
            db,
            driver.id,
            "trip_dispatched",
            f"Admin vừa điều phối chuyến #{trip.id} cho bạn",
            f"{trip.origin_name.split(',')[0]} → {trip.dest_name.split(',')[0]} lúc {fmt_vn(trip.departure_time, True)} ({len(created_bookings)} đơn khách).",
            "/bookings",
        )
        for bk in created_bookings:
            mode_txt = "Bao nguyên chuyến" if bk.booking_mode == "CHARTER" else f"Đi ghép ({bk.seats_booked} chỗ)"
            NotificationService.notify(
                db,
                bk.passenger_id,
                "request_dispatched",
                f"Đơn đặt chuyến của bạn đã có Tài xế nhận (#{trip.id})",
                f"Tài xế {driver.full_name} ({vehicle.brand} {vehicle.model} · {vehicle.license_plate}) sẽ đón bạn lúc {fmt_vn(trip.departure_time, True)}. Cước lộ trình {bk.segment_km} km: {int(bk.total_price):,}đ.",
                "/bookings",
            )
            ChatService.emit_journey_alert(
                db,
                trip,
                bk.passenger_id,
                ALERT_PREFIX_DISPATCH,
                f"Hệ thống đã điều phối Tài xế {driver.full_name} ({vehicle.license_plate}) phục vụ lộ trình {bk.pickup_name.split(',')[0]} → {bk.dropoff_name.split(',')[0]} ({bk.segment_km} km · {mode_txt} · {int(bk.total_price):,}đ).",
            )

        return {
            "ok": True,
            "trip_id": trip.id,
            "driver_id": driver.id,
            "bookings_created": len(created_bookings),
        }

    @staticmethod
    def assign_request_to_existing_trip(
        db: Session, admin: User, payload: DispatchAssignRequestIn
    ) -> Dict[str, Any]:
        """Ghép 1 đơn đặt chuyến của khách vào 1 chuyến xe đang mở sẵn (tính giá đúng theo km chặng)."""
        settings = SettingsService.all(db)
        now = utcnow()

        rr = (
            db.query(RideRequest)
            .options(joinedload(RideRequest.user))
            .filter(RideRequest.id == payload.request_id)
            .first()
        )
        if not rr or rr.status != "OPEN":
            raise HTTPException(400, "Đơn đặt chuyến không tồn tại hoặc đã được xử lý")

        trip = BookingController._lock_trip(db, payload.trip_id)
        if trip.status not in ("OPEN", "FULL") or trip.departure_time <= now:
            raise HTTPException(400, "Chuyến xe không còn ở trạng thái mở nhận khách trước giờ chạy")
        if trip.driver_id == rr.user_id:
            raise HTTPException(400, "Hành khách trùng với tài xế của chuyến xe này")

        dup = (
            db.query(Booking)
            .filter(
                Booking.trip_id == trip.id,
                Booking.passenger_id == rr.user_id,
                Booking.status.in_(ACTIVE_BOOKING_STATUSES),
            )
            .first()
        )
        if dup:
            raise HTTPException(400, "Hành khách này đã có đặt chỗ trên chuyến xe được chọn")

        mode = (rr.booking_mode or "SHARED").upper()
        seg = SegmentPricingService.measure_segment_on_trip(
            trip, rr.origin_lat, rr.origin_lng, rr.dest_lat, rr.dest_lng
        )
        avail = SegmentPricingService.available_seats_for_segment(
            trip, seg["start_pct"], seg["end_pct"], booking_mode=mode
        )
        needed = trip.total_seats if mode == "CHARTER" else rr.seats
        if avail < needed:
            raise HTTPException(
                400,
                f"Đoạn lộ trình này trên chuyến #{trip.id} chỉ còn {avail} chỗ trống (đơn cần {needed} chỗ)",
            )

        fare = SegmentPricingService.calculate_trip_booking_fare(
            trip, seg["segment_km"], seg["ratio"], rr.seats, mode, settings
        )
        bk = Booking(
            trip_id=trip.id,
            passenger_id=rr.user_id,
            seats_booked=needed,
            total_price=fare["total_price"],
            booking_mode=mode,
            segment_km=seg["segment_km"],
            route_start_pct=seg["start_pct"],
            route_end_pct=seg["end_pct"],
            pickup_name=rr.origin_name,
            pickup_lat=rr.origin_lat,
            pickup_lng=rr.origin_lng,
            dropoff_name=rr.dest_name,
            dropoff_lat=rr.dest_lat,
            dropoff_lng=rr.dest_lng,
            pickup_note=rr.note,
            status="CONFIRMED",
            confirmed_at=now,
        )
        db.add(bk)
        rr.status = "DISPATCHED"
        rr.assigned_trip_id = trip.id
        db.flush()
        db.refresh(trip)
        SegmentPricingService.sync_trip_capacity_state(trip)
        db.commit()

        pax_name = rr.user.full_name if rr.user else "Hành khách"
        NotificationService.notify(
            db,
            trip.driver_id,
            "passenger_dispatched",
            f"Admin vừa ghép thêm khách {pax_name} vào chuyến #{trip.id}",
            f"Chặng: {rr.origin_name.split(',')[0]} → {rr.dest_name.split(',')[0]} ({seg['segment_km']} km · {int(fare['total_price']):,}đ).",
            "/bookings",
        )
        NotificationService.notify(
            db,
            rr.user_id,
            "request_dispatched",
            f"Đơn đặt chuyến #{rr.id} đã được ghép vào chuyến #{trip.id}",
            f"Tài xế {trip.driver.full_name if trip.driver else ''} · Khởi hành {fmt_vn(trip.departure_time, True)} · Giá chặng {seg['segment_km']} km: {int(fare['total_price']):,}đ.",
            "/bookings",
        )
        ChatService.emit_journey_alert(
            db,
            trip,
            rr.user_id,
            ALERT_PREFIX_DISPATCH,
            f"Quản trị viên đã ghép đơn của {pax_name} vào chuyến #{trip.id} (Chặng {rr.origin_name.split(',')[0]} → {rr.dest_name.split(',')[0]} · {seg['segment_km']} km · {int(fare['total_price']):,}đ).",
        )

        return {
            "ok": True,
            "trip_id": trip.id,
            "booking_id": bk.id,
            "segment_km": seg["segment_km"],
            "total_price": fare["total_price"],
        }

    @staticmethod
    def reassign_trip_driver(
        db: Session, admin: User, trip_id: int, payload: DispatchReassignDriverIn
    ) -> Dict[str, Any]:
        """Đổi Tài xế & Phương tiện cho một chuyến xe đang mở khi tài xế cũ gặp sự cố."""
        trip = BookingController._lock_trip(db, trip_id)
        if trip.status not in ("OPEN", "FULL"):
            raise HTTPException(400, f"Chỉ có thể đổi tài xế khi chuyến chưa lăn bánh (hiện tại: {trip.status})")

        new_driver = db.query(User).filter(User.id == payload.driver_id, User.is_active == True).first()  # noqa: E712
        if not new_driver:
            raise HTTPException(404, "Tài xế thay thế không tồn tại hoặc đang bị khóa")
        if new_driver.id == trip.driver_id:
            raise HTTPException(400, "Tài xế mới trùng với tài xế hiện tại của chuyến xe")

        new_vehicle = db.query(Vehicle).filter(
            Vehicle.id == payload.vehicle_id, Vehicle.driver_id == new_driver.id
        ).first()
        if not new_vehicle:
            raise HTTPException(400, "Phương tiện không thuộc sở hữu của tài xế mới")

        active_bks = [b for b in trip.bookings if b.status in ("PENDING", "CONFIRMED")]
        if any(b.passenger_id == new_driver.id for b in active_bks):
            raise HTTPException(400, "Tài xế mới đang là hành khách trên chính chuyến xe này")

        # Tính số ghế cao điểm nhất hiện đang được CONFIRMED trên chuyến
        peak_confirmed = trip.total_seats - SegmentPricingService.available_seats_for_segment(trip, 0.0, 100.0)
        if new_vehicle.max_shared_seats < peak_confirmed:
            raise HTTPException(
                400,
                f"Xe mới chỉ có {new_vehicle.max_shared_seats} ghế khách, không đủ cho {peak_confirmed} chỗ đã xác nhận trên chuyến",
            )

        TripController._check_driver_overlap(
            db, new_driver.id, trip.departure_time, trip.est_duration_sec or 1800
        )

        old_driver_id = trip.driver_id
        old_driver_name = trip.driver.full_name if trip.driver else f"#{old_driver_id}"
        reason_clean = payload.reason.strip()

        trip.driver_id = new_driver.id
        trip.vehicle_id = new_vehicle.id
        trip.total_seats = max(peak_confirmed, min(trip.total_seats, new_vehicle.max_shared_seats))
        trip.is_dispatched = True
        trip.dispatched_by_id = admin.id

        # Cập nhật chủ phòng chat của chuyến sang tài xế mới để liên lạc không bị gián đoạn
        db.query(Conversation).filter(Conversation.trip_id == trip.id).update(
            {Conversation.driver_id: new_driver.id}, synchronize_session=False
        )

        db.flush()
        SegmentPricingService.sync_trip_capacity_state(trip)
        db.commit()

        route_short = f"{trip.origin_name.split(',')[0]} → {trip.dest_name.split(',')[0]}"
        NotificationService.notify(
            db,
            old_driver_id,
            "trip_reassigned_out",
            f"Chuyến #{trip.id} đã được điều phối sang tài xế khác",
            f"Tài xế tiếp nhận: {new_driver.full_name}. Lý do: {reason_clean}",
            "/bookings",
        )
        NotificationService.notify(
            db,
            new_driver.id,
            "trip_reassigned_in",
            f"Admin điều phối bạn tiếp nhận chuyến #{trip.id}",
            f"Tuyến {route_short} lúc {fmt_vn(trip.departure_time, True)} (thay thế {old_driver_name}). Lý do: {reason_clean}",
            "/bookings",
        )
        for b in active_bks:
            NotificationService.notify(
                db,
                b.passenger_id,
                "trip_driver_changed",
                f"Thay đổi tài xế phục vụ chuyến #{trip.id}",
                f"Tài xế mới: {new_driver.full_name} ({new_vehicle.brand} {new_vehicle.model} · {new_vehicle.license_plate}). Lý do: {reason_clean}",
                "/bookings",
            )
            ChatService.emit_journey_alert(
                db,
                trip,
                b.passenger_id,
                ALERT_PREFIX_DISPATCH,
                f"Điều phối thay đổi tài xế: Tài xế {new_driver.full_name} ({new_vehicle.brand} {new_vehicle.model} · {new_vehicle.license_plate}) sẽ tiếp nhận phục vụ chuyến đi của bạn. Lý do: {reason_clean}.",
            )

        return {
            "ok": True,
            "trip_id": trip.id,
            "old_driver_id": old_driver_id,
            "new_driver_id": new_driver.id,
            "new_vehicle_id": new_vehicle.id,
        }
