"""Nghiệp vụ Chuyến xe: Đăng tin, Sửa, Nhân bản, Tìm kiếm theo lộ trình/bán kính, Bắt đầu/ETA/Theo dõi vị trí."""
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException
from sqlalchemy.orm import Session, joinedload

from app.core.config import fmt_vn, iso_utc, utcnow, vn_day_bounds_utc
from app.core.geo import decode_polyline, haversine_km, nearest_vertex, normalize_text, polyline_match
from app.models.entities import ACTIVE_TRIP_STATUSES, Booking, Trip, User, Vehicle
from app.schemas.dto import PositionUpdate, TripClone, TripCreate, TripUpdate
from app.services.expiry import ExpiryService
from app.services.notifications import NotificationService
from app.services.realtime import hub
from app.services.routing import RoutingService
from app.services.settings_service import SettingsService


class TripController:
    @staticmethod
    def _check_driver_overlap(
        db: Session,
        driver_id: int,
        start_utc: datetime,
        est_sec: float,
        exclude_trip_id: Optional[int] = None,
    ) -> None:
        """BR1.5: Một tài xế không có 2 chuyến đang hoạt động trùng khung giờ."""
        end_utc = start_utc + timedelta(seconds=max(est_sec, 1800))
        q = db.query(Trip).filter(
            Trip.driver_id == driver_id,
            Trip.status.in_(ACTIVE_TRIP_STATUSES),
        )
        if exclude_trip_id is not None:
            q = q.filter(Trip.id != exclude_trip_id)
        for t in q.all():
            t_end = t.departure_time + timedelta(seconds=max(t.est_duration_sec or 0, 1800))
            # Giao nhau nếu start < t_end và end > t_start (cộng đệm 15 phút)
            pad = timedelta(minutes=15)
            if start_utc < (t_end + pad) and (end_utc + pad) > t.departure_time:
                raise HTTPException(
                    400,
                    f"Khung giờ bị trùng với chuyến #{t.id} ({fmt_vn(t.departure_time, True)}) của bạn",
                )

    @staticmethod
    def _compute_route_fields(
        db: Session,
        o_lat: float,
        o_lng: float,
        d_lat: float,
        d_lng: float,
        departure_time: datetime,
        route_index: int = 0,
    ) -> dict:
        settings = SettingsService.all(db)
        prov, routes = RoutingService.get_routes([(o_lat, o_lng), (d_lat, d_lng)], alternatives=True)
        chosen = routes[route_index] if 0 <= route_index < len(routes) else routes[0]
        factor = 1.0 if prov.has_live_traffic else SettingsService.traffic_factor(settings, departure_time)
        est_sec = round(chosen.duration_sec * factor, 1)
        return {
            "distance_km": round(chosen.distance_m / 1000.0, 2),
            "route_distance_m": round(chosen.distance_m, 1),
            "route_duration_sec": round(chosen.duration_sec, 1),
            "traffic_factor": round(factor, 2),
            "est_duration_sec": est_sec,
            "planned_arrival_time": departure_time + timedelta(seconds=est_sec),
            "route_polyline": chosen.polyline,
            "route_provider": chosen.provider,
        }

    @staticmethod
    def create_trip(db: Session, driver: User, trip_in: TripCreate) -> Trip:
        settings = SettingsService.all(db)
        now = utcnow()
        min_lead = timedelta(minutes=settings["min_lead_minutes"])

        if trip_in.departure_time <= now + min_lead:
            raise HTTPException(
                400,
                f"Thời gian xuất phát phải sau thời điểm hiện tại ít nhất {int(settings['min_lead_minutes'])} phút",
            )

        if haversine_km(trip_in.origin_lat, trip_in.origin_lng, trip_in.dest_lat, trip_in.dest_lng) < 0.5:
            raise HTTPException(400, "Điểm đi và điểm đến phải cách nhau tối thiểu 500m")

        vehicle = db.query(Vehicle).filter(
            Vehicle.id == trip_in.vehicle_id, Vehicle.driver_id == driver.id
        ).first()
        if not vehicle:
            raise HTTPException(404, "Không tìm thấy phương tiện hoặc xe không thuộc quyền sở hữu của bạn")

        if not vehicle.validate_seat_capacity(trip_in.total_seats):
            raise HTTPException(
                400,
                f"Số ghế chia sẻ ({trip_in.total_seats}) vượt quá số ghế khách tối đa của xe ({vehicle.max_shared_seats} ghế, đã trừ 1 chỗ tài xế)",
            )

        route_info = TripController._compute_route_fields(
            db,
            trip_in.origin_lat,
            trip_in.origin_lng,
            trip_in.dest_lat,
            trip_in.dest_lng,
            trip_in.departure_time,
            trip_in.route_index,
        )
        TripController._check_driver_overlap(db, driver.id, trip_in.departure_time, route_info["est_duration_sec"])

        trip = Trip(
            driver_id=driver.id,
            vehicle_id=vehicle.id,
            origin_name=trip_in.origin_name.strip(),
            origin_lat=trip_in.origin_lat,
            origin_lng=trip_in.origin_lng,
            dest_name=trip_in.dest_name.strip(),
            dest_lat=trip_in.dest_lat,
            dest_lng=trip_in.dest_lng,
            origin_norm=normalize_text(trip_in.origin_name),
            dest_norm=normalize_text(trip_in.dest_name),
            departure_time=trip_in.departure_time,
            total_seats=trip_in.total_seats,
            available_seats=trip_in.total_seats,
            price_per_seat=trip_in.price_per_seat,
            auto_accept=trip_in.auto_accept,
            notes=trip_in.notes,
            status="OPEN",
            **route_info,
        )
        db.add(trip)
        db.commit()
        return TripController.get_trip(db, trip.id)

    @staticmethod
    def get_trip(db: Session, trip_id: int) -> Trip:
        t = (
            db.query(Trip)
            .options(joinedload(Trip.driver), joinedload(Trip.vehicle))
            .filter(Trip.id == trip_id)
            .first()
        )
        if not t:
            raise HTTPException(404, "Không tìm thấy chuyến xe")
        return t

    @staticmethod
    def update_trip(db: Session, trip_id: int, driver: User, data: TripUpdate) -> Trip:
        trip = TripController.get_trip(db, trip_id)
        if trip.driver_id != driver.id and driver.role != "ADMIN":
            raise HTTPException(403, "Bạn không có quyền sửa chuyến xe này")
        if trip.status not in ("OPEN", "FULL"):
            raise HTTPException(400, f"Không thể sửa chuyến xe đang ở trạng thái {trip.status}")

        confirmed_count = (
            db.query(Booking)
            .filter(Booking.trip_id == trip.id, Booking.status == "CONFIRMED")
            .count()
        )
        changes = data.model_dump(exclude_unset=True)

        core_fields = {"origin_name", "origin_lat", "origin_lng", "dest_name", "dest_lat", "dest_lng", "departure_time", "route_index"}
        if confirmed_count > 0 and any(k in changes for k in core_fields):
            raise HTTPException(400, "Đã có hành khách được duyệt, không thể sửa điểm đi/đến hoặc giờ khởi hành")

        if "total_seats" in changes and changes["total_seats"] is not None:
            new_total = changes["total_seats"]
            if not trip.vehicle.validate_seat_capacity(new_total):
                raise HTTPException(400, f"Số ghế tối đa cho xe này là {trip.vehicle.max_shared_seats}")
            booked = trip.total_seats - trip.available_seats
            if new_total < booked:
                raise HTTPException(400, f"Số ghế mới không thể nhỏ hơn số ghế đã xác nhận ({booked})")
            trip.total_seats = new_total
            trip.available_seats = new_total - booked
            trip.status = "FULL" if trip.available_seats == 0 else "OPEN"

        for k in ("origin_name", "origin_lat", "origin_lng", "dest_name", "dest_lat", "dest_lng", "departure_time", "price_per_seat", "notes", "auto_accept"):
            if k in changes and changes[k] is not None:
                setattr(trip, k, changes[k].strip() if isinstance(changes[k], str) else changes[k])

        if "origin_name" in changes:
            trip.origin_norm = normalize_text(trip.origin_name)
        if "dest_name" in changes:
            trip.dest_norm = normalize_text(trip.dest_name)

        if any(k in changes for k in core_fields):
            if trip.departure_time <= utcnow():
                raise HTTPException(400, "Giờ khởi hành phải ở tương lai")
            if haversine_km(trip.origin_lat, trip.origin_lng, trip.dest_lat, trip.dest_lng) < 0.5:
                raise HTTPException(400, "Điểm đi và điểm đến quá gần nhau")
            rinfo = TripController._compute_route_fields(
                db, trip.origin_lat, trip.origin_lng, trip.dest_lat, trip.dest_lng,
                trip.departure_time, changes.get("route_index", 0) or 0,
            )
            TripController._check_driver_overlap(db, trip.driver_id, trip.departure_time, rinfo["est_duration_sec"], trip.id)
            for rk, rv in rinfo.items():
                setattr(trip, rk, rv)

        db.commit()
        return TripController.get_trip(db, trip.id)

    @staticmethod
    def clone_trip(db: Session, trip_id: int, driver: User, payload: TripClone) -> dict:
        """Q-1c: Nhân bản một chuyến xe sang các ngày/giờ khác nhau."""
        src = TripController.get_trip(db, trip_id)
        if src.driver_id != driver.id:
            raise HTTPException(403, "Chỉ chủ chuyến mới có thể nhân bản")
        settings = SettingsService.all(db)
        min_lead = timedelta(minutes=settings["min_lead_minutes"])
        now = utcnow()
        created: List[Trip] = []
        skipped: List[Dict[str, Any]] = []

        for dt in payload.departure_times:
            if dt <= now + min_lead:
                skipped.append({"departure_time": iso_utc(dt), "reason": "Quá gần hoặc trong quá khứ"})
                continue
            try:
                TripController._check_driver_overlap(db, driver.id, dt, src.est_duration_sec or 1800)
            except HTTPException as e:
                skipped.append({"departure_time": iso_utc(dt), "reason": e.detail})
                continue

            factor = SettingsService.traffic_factor(settings, dt)
            est_sec = round((src.route_duration_sec or 1800) * factor, 1)
            new_t = Trip(
                driver_id=driver.id,
                vehicle_id=src.vehicle_id,
                origin_name=src.origin_name,
                origin_lat=src.origin_lat,
                origin_lng=src.origin_lng,
                dest_name=src.dest_name,
                dest_lat=src.dest_lat,
                dest_lng=src.dest_lng,
                origin_norm=src.origin_norm,
                dest_norm=src.dest_norm,
                departure_time=dt,
                total_seats=src.total_seats,
                available_seats=src.total_seats,
                price_per_seat=src.price_per_seat,
                auto_accept=src.auto_accept,
                notes=src.notes,
                status="OPEN",
                distance_km=src.distance_km,
                route_distance_m=src.route_distance_m,
                route_duration_sec=src.route_duration_sec,
                traffic_factor=round(factor, 2),
                est_duration_sec=est_sec,
                planned_arrival_time=dt + timedelta(seconds=est_sec),
                route_polyline=src.route_polyline,
                route_provider=src.route_provider,
            )
            db.add(new_t)
            db.flush()
            created.append(new_t)

        db.commit()
        return {
            "created": [TripController.get_trip(db, t.id) for t in created],
            "skipped": skipped,
        }

    @staticmethod
    def start_trip(db: Session, trip_id: int, driver: User) -> Trip:
        """Tài xế bấm Bắt đầu chuyến đi -> Tính ETA thực tế lúc khởi hành và đẩy realtime cho khách."""
        trip = TripController.get_trip(db, trip_id)
        if trip.driver_id != driver.id and driver.role != "ADMIN":
            raise HTTPException(403, "Chỉ tài xế của chuyến xe mới có quyền bắt đầu chuyến")
        if trip.status not in ("OPEN", "FULL"):
            raise HTTPException(400, f"Chỉ có thể bắt đầu chuyến đang OPEN/FULL (hiện tại: {trip.status})")

        settings = SettingsService.all(db)
        now = utcnow()
        window = timedelta(minutes=settings["start_window_minutes"])
        if trip.departure_time - now > window:
            raise HTTPException(
                400,
                f"Chưa đến giờ xuất phát (chỉ được bắt đầu sớm tối đa {int(settings['start_window_minutes'])} phút)",
            )

        # Tính lại lộ trình & thời gian di chuyển tại thời điểm bấm Bắt đầu
        rinfo = TripController._compute_route_fields(
            db, trip.origin_lat, trip.origin_lng, trip.dest_lat, trip.dest_lng, now, 0
        )
        eta_at = now + timedelta(seconds=rinfo["est_duration_sec"])

        trip.status = "IN_PROGRESS"
        trip.started_at = now
        trip.initial_eta_at = eta_at
        trip.eta_at = eta_at
        trip.remaining_duration_sec = rinfo["est_duration_sec"]
        trip.progress_pct = 0.0
        trip.last_lat = trip.origin_lat
        trip.last_lng = trip.origin_lng
        trip.last_position_at = now
        trip.last_eta_refresh_at = now
        if not trip.route_polyline:
            trip.route_polyline = rinfo["route_polyline"]

        # Tính ETA đến từng điểm đón của các booking đã CONFIRMED
        pts = decode_polyline(trip.route_polyline or "")
        confirmed_bookings = [b for b in trip.bookings if b.status == "CONFIRMED"]
        for b in confirmed_bookings:
            if b.pickup_lat is not None and b.pickup_lng is not None and len(pts) >= 2:
                idx, _ = nearest_vertex(pts, b.pickup_lat, b.pickup_lng)
                frac = idx / max(len(pts) - 1, 1)
                b.pickup_eta_at = now + timedelta(seconds=rinfo["est_duration_sec"] * frac)
            else:
                b.pickup_eta_at = now

        # Các booking còn PENDING khi xe bắt đầu chạy -> tự hủy/hết hạn
        pending_bookings = [b for b in trip.bookings if b.status == "PENDING"]
        for b in pending_bookings:
            b.status = "EXPIRED"
            b.cancelled_by = "SYSTEM"
            b.cancel_reason = "Chuyến xe đã bắt đầu khởi hành"

        db.commit()

        # Đẩy realtime ETA + Thông báo cho hành khách
        live_event = {
            "type": "trip_eta_update",
            "trip_id": trip.id,
            "status": trip.status,
            "lat": trip.last_lat,
            "lng": trip.last_lng,
            "started_at": iso_utc(trip.started_at),
            "initial_eta_at": iso_utc(trip.initial_eta_at),
            "eta_at": iso_utc(trip.eta_at),
            "remaining_duration_sec": trip.remaining_duration_sec,
            "progress_pct": 0.0,
            "delay_minutes": 0.0,
        }
        hub.publish_many([b.passenger_id for b in confirmed_bookings] + [driver.id], live_event)
        from app.services.chat_and_requests import (
            ALERT_PREFIX_STARTED,
            ChatService,
        )
        for b in confirmed_bookings:
            NotificationService.notify(
                db,
                b.passenger_id,
                "trip_started",
                f"Chuyến #{trip.id} đã khởi hành!",
                f"Tài xế đã bấm Bắt đầu. Dự kiến đến nơi lúc {fmt_vn(eta_at)} (tại điểm đón: {fmt_vn(b.pickup_eta_at or now)}).",
                f"/bookings?trip_id={trip.id}",
            )
            pickup_short = (b.pickup_name or trip.origin_name).split(",")[0]
            ChatService.emit_journey_alert(
                db,
                trip,
                b.passenger_id,
                ALERT_PREFIX_STARTED,
                f"Xe đã bắt đầu khởi hành! Tài xế dự kiến tới điểm đón {pickup_short} lúc {fmt_vn(b.pickup_eta_at or now)} và dự kiến đến điểm cuối lúc {fmt_vn(eta_at)}.",
            )
        for b in pending_bookings:
            NotificationService.notify(
                db, b.passenger_id, "booking_expired", f"Đặt chỗ #{b.id} hết hạn",
                "Chuyến xe đã khởi hành trước khi yêu cầu được duyệt.", "/bookings",
            )
        return TripController.get_trip(db, trip.id)

    @staticmethod
    def update_position(db: Session, trip_id: int, driver: User, pos: PositionUpdate) -> dict:
        """Cập nhật vị trí GPS (hoặc từ nút Mô phỏng di chuyển) và tính lại ETA."""
        trip = TripController.get_trip(db, trip_id)
        if trip.driver_id != driver.id and driver.role != "ADMIN":
            raise HTTPException(403, "Chỉ tài xế mới được cập nhật vị trí chuyến xe")
        if trip.status != "IN_PROGRESS":
            raise HTTPException(400, "Chuyến xe không ở trạng thái Đang di chuyển (IN_PROGRESS)")

        now = utcnow()
        pts = decode_polyline(trip.route_polyline or "")
        progress_pct = trip.progress_pct or 0.0
        rem_sec = trip.remaining_duration_sec

        if len(pts) >= 2:
            idx, _ = nearest_vertex(pts, pos.lat, pos.lng)
            progress_pct = round((idx / (len(pts) - 1)) * 100.0, 1)
            rem_ratio = max(0.0, 1.0 - (idx / (len(pts) - 1)))
            base_dur = trip.est_duration_sec or 1800.0
            rem_sec = round(base_dur * rem_ratio, 1)
        else:
            total_d = max(haversine_km(trip.origin_lat, trip.origin_lng, trip.dest_lat, trip.dest_lng), 0.5)
            rem_d = haversine_km(pos.lat, pos.lng, trip.dest_lat, trip.dest_lng)
            rem_ratio = min(1.0, max(0.0, rem_d / total_d))
            progress_pct = round((1.0 - rem_ratio) * 100.0, 1)
            rem_sec = round((trip.est_duration_sec or 1800.0) * rem_ratio, 1)

        # Nếu là GPS thật và cách lần gọi định tuyến > 60s -> làm mới qua RoutingService
        if pos.source == "gps" and (
            trip.last_eta_refresh_at is None or (now - trip.last_eta_refresh_at).total_seconds() >= 60
        ):
            try:
                settings = SettingsService.all(db)
                prov, rts = RoutingService.get_routes([(pos.lat, pos.lng), (trip.dest_lat, trip.dest_lng)], alternatives=False)
                factor = 1.0 if prov.has_live_traffic else SettingsService.traffic_factor(settings, now)
                rem_sec = round(rts[0].duration_sec * factor, 1)
                trip.last_eta_refresh_at = now
            except Exception:
                pass

        eta_at = now + timedelta(seconds=rem_sec or 0)
        delay_min = 0.0
        if trip.initial_eta_at:
            delay_min = round((eta_at - trip.initial_eta_at).total_seconds() / 60.0, 1)

        trip.last_lat = pos.lat
        trip.last_lng = pos.lng
        trip.last_position_at = now
        trip.progress_pct = progress_pct
        trip.remaining_duration_sec = rem_sec
        trip.eta_at = eta_at
        db.commit()

        confirmed_pids = [b.passenger_id for b in trip.bookings if b.status == "CONFIRMED"]
        event = {
            "type": "trip_eta_update",
            "trip_id": trip.id,
            "status": trip.status,
            "lat": pos.lat,
            "lng": pos.lng,
            "position_at": iso_utc(now),
            "started_at": iso_utc(trip.started_at),
            "initial_eta_at": iso_utc(trip.initial_eta_at),
            "eta_at": iso_utc(eta_at),
            "remaining_duration_sec": rem_sec,
            "progress_pct": progress_pct,
            "delay_minutes": delay_min,
        }
        hub.publish_many(confirmed_pids + [driver.id], event)
        # Khi xe đạt >= 75% lộ trình hoặc còn <= 10 phút -> tự động đẩy thông báo "Chuẩn bị kết thúc" vào khung chat
        from app.services.chat_and_requests import ChatService
        ChatService.check_and_emit_auto_alerts_for_trip(db, trip)
        return event

    @staticmethod
    def simulate_step(db: Session, trip_id: int, driver: User) -> dict:
        """Tiến mô phỏng ~10% lộ trình (nút 'Di chuyển tiếp' trong khung chat)."""
        trip = TripController.get_trip(db, trip_id)
        if trip.driver_id != driver.id and driver.role != "ADMIN":
            raise HTTPException(403, "Chỉ tài xế mới được mô phỏng di chuyển chuyến xe")
        if trip.status != "IN_PROGRESS":
            raise HTTPException(400, "Chuyến xe không ở trạng thái Đang di chuyển (IN_PROGRESS)")

        pts = decode_polyline(trip.route_polyline or "")
        if len(pts) >= 2:
            cur = max(0, min(len(pts) - 1, round((trip.progress_pct or 0.0) / 100 * (len(pts) - 1))))
            step = max(1, round((len(pts) - 1) * 0.1))
            nxt = min(len(pts) - 1, cur + step)
            lat, lng = pts[nxt]
        else:
            ratio = min(1.0, max(0.0, (trip.progress_pct or 0.0) / 100 + 0.1))
            lat = trip.origin_lat + (trip.dest_lat - trip.origin_lat) * ratio
            lng = trip.origin_lng + (trip.dest_lng - trip.origin_lng) * ratio
        return TripController.update_position(
            db, trip_id, driver, PositionUpdate(lat=lat, lng=lng, source="sim")
        )

    @staticmethod
    def complete_trip(db: Session, trip_id: int, driver: User) -> Trip:
        trip = TripController.get_trip(db, trip_id)
        if trip.driver_id != driver.id and driver.role != "ADMIN":
            raise HTTPException(403, "Chỉ tài xế mới có quyền hoàn thành chuyến xe")
        if trip.status != "IN_PROGRESS":
            raise HTTPException(400, "Chỉ có thể hoàn thành chuyến xe đang di chuyển (IN_PROGRESS)")

        now = utcnow()
        trip.status = "COMPLETED"
        trip.arrived_at = now
        trip.eta_at = now
        trip.remaining_duration_sec = 0.0
        trip.progress_pct = 100.0
        trip.last_lat = trip.dest_lat
        trip.last_lng = trip.dest_lng

        confirmed = [b for b in trip.bookings if b.status == "CONFIRMED"]
        for b in confirmed:
            b.status = "COMPLETED"

        db.commit()

        hub.publish_many([b.passenger_id for b in confirmed] + [driver.id], {
            "type": "trip_eta_update",
            "trip_id": trip.id,
            "status": "COMPLETED",
            "progress_pct": 100.0,
            "arrived_at": iso_utc(now),
        })
        from app.services.chat_and_requests import (
            ALERT_PREFIX_COMPLETED,
            ChatService,
        )
        for b in confirmed:
            NotificationService.notify(
                db,
                b.passenger_id,
                "trip_completed",
                f"Chuyến #{trip.id} đã hoàn thành",
                "Chuyến đi đã kết thúc. Bạn có thể gửi đánh giá 1-5 sao cho tài xế.",
                "/bookings",
            )
            drop_short = (b.dropoff_name or trip.dest_name).split(",")[0]
            ChatService.emit_journey_alert(
                db,
                trip,
                b.passenger_id,
                ALERT_PREFIX_COMPLETED,
                f"Chuyến xe đã về tới điểm đến {drop_short} an toàn lúc {fmt_vn(now)}. Cảm ơn bạn đã đồng hành trên chuyến đi này!",
            )
        return TripController.get_trip(db, trip.id)

    @staticmethod
    def cancel_trip(db: Session, trip_id: int, actor: User, reason: str) -> Trip:
        from sqlalchemy import text
        if db.bind and db.bind.dialect.name == "mssql":
            db.execute(text("SELECT id FROM trips WITH (UPDLOCK, ROWLOCK) WHERE id = :tid"), {"tid": trip_id})
        elif db.bind and db.bind.dialect.name == "postgresql":
            db.execute(text("SELECT id FROM trips WHERE id = :tid FOR UPDATE"), {"tid": trip_id})
        trip = (
            db.query(Trip)
            .populate_existing()
            .options(joinedload(Trip.driver), joinedload(Trip.vehicle), joinedload(Trip.bookings))
            .filter(Trip.id == trip_id)
            .first()
        )
        if not trip:
            raise HTTPException(404, "Không tìm thấy chuyến xe")
        if trip.driver_id != actor.id and actor.role != "ADMIN":
            raise HTTPException(403, "Bạn không có quyền hủy chuyến xe này")
        if trip.status not in ("OPEN", "FULL"):
            raise HTTPException(400, f"Không thể hủy chuyến đang ở trạng thái {trip.status}")

        clean_reason = reason.strip()
        trip.status = "CANCELLED"
        trip.cancel_reason = clean_reason
        trip.available_seats = trip.total_seats

        affected = []
        for b in trip.bookings:
            if b.status in ("PENDING", "CONFIRMED"):
                b.status = "CANCELLED"
                b.cancelled_by = "DRIVER" if actor.id == trip.driver_id else "SYSTEM"
                b.cancel_reason = f"Tài xế hủy chuyến: {clean_reason}"
                b.expires_at = None
                affected.append(b.passenger_id)

        db.commit()

        unique_pids = list(set(affected))
        if unique_pids:
            hub.publish_many(unique_pids + [trip.driver_id], {
                "type": "trip_eta_update",
                "trip_id": trip.id,
                "status": "CANCELLED",
                "cancel_reason": clean_reason,
            })
        for pid in unique_pids:
            NotificationService.notify(
                db,
                pid,
                "trip_cancelled",
                f"Chuyến #{trip.id} đã bị hủy bởi tài xế",
                f"Đặt chỗ của bạn đã tự động hủy. Lý do: {clean_reason}",
                "/bookings",
            )
        return TripController.get_trip(db, trip.id)

    @staticmethod
    def search_trips(
        db: Session,
        origin_text: Optional[str] = None,
        dest_text: Optional[str] = None,
        origin_lat: Optional[float] = None,
        origin_lng: Optional[float] = None,
        dest_lat: Optional[float] = None,
        dest_lng: Optional[float] = None,
        radius_km: Optional[float] = None,
        date_str: Optional[str] = None,
        time_from: Optional[str] = None,
        time_to: Optional[str] = None,
        min_seats: int = 1,
        max_price: Optional[float] = None,
        sort: str = "departure_asc",
        include_past: bool = False,
        driver_id: Optional[int] = None,
        status_filter: Optional[str] = None,
        page: int = 1,
        page_size: int = 20,
    ) -> dict:
        ExpiryService.sweep(db)
        settings = SettingsService.all(db)
        r_km = radius_km if radius_km is not None else settings["search_default_radius_km"]
        now = utcnow()

        q = db.query(Trip).options(
            joinedload(Trip.driver), joinedload(Trip.vehicle), joinedload(Trip.bookings)
        )

        if driver_id is not None:
            q = q.filter(Trip.driver_id == driver_id)
        if status_filter and status_filter != "ALL":
            q = q.filter(Trip.status == status_filter)
        elif not include_past and driver_id is None:
            q = q.filter(Trip.status == "OPEN", Trip.available_seats >= min_seats, Trip.departure_time > now)

        if min_seats > 1 and driver_id is None:
            q = q.filter(Trip.available_seats >= min_seats)
        if max_price is not None:
            q = q.filter(Trip.price_per_seat <= max_price)

        if date_str and date_str.strip():
            try:
                d = datetime.strptime(date_str.strip(), "%Y-%m-%d").date()
                start_utc, end_utc = vn_day_bounds_utc(d)
                q = q.filter(Trip.departure_time >= start_utc, Trip.departure_time < end_utc)
            except ValueError:
                pass

        # Lọc thô trong DB rồi tinh lọc hình học + không dấu bằng Python
        candidates = q.order_by(Trip.departure_time.asc()).all()

        o_norm = normalize_text(origin_text)
        d_norm = normalize_text(dest_text)
        has_o_geo = origin_lat is not None and origin_lng is not None
        has_d_geo = dest_lat is not None and dest_lng is not None

        def _time_in_range(dt_utc: datetime) -> bool:
            if not time_from and not time_to:
                return True
            from app.core.config import to_vn
            hhmm = to_vn(dt_utc).strftime("%H:%M")
            if time_from and hhmm < time_from:
                return False
            if time_to and hhmm > time_to:
                return False
            return True

        matched: List[Tuple[Trip, Optional[dict]]] = []
        for t in candidates:
            if not _time_in_range(t.departure_time):
                continue

            match_info: Optional[dict] = None
            if has_o_geo and has_d_geo:
                d1 = haversine_km(origin_lat, origin_lng, t.origin_lat, t.origin_lng)
                d2 = haversine_km(dest_lat, dest_lng, t.dest_lat, t.dest_lng)
                if d1 <= r_km and d2 <= r_km:
                    match_info = {"type": "ENDPOINT", "pickup_distance_km": round(d1, 2), "drop_distance_km": round(d2, 2)}
                else:
                    pts = decode_polyline(t.route_polyline or "")
                    corr = polyline_match(pts, (origin_lat, origin_lng), (dest_lat, dest_lng), r_km)
                    if corr:
                        match_info = {"type": "CORRIDOR", "pickup_distance_km": round(corr[0], 2), "drop_distance_km": round(corr[1], 2)}
                    else:
                        continue
                # Kiểm tra đúng đoạn đường khách tìm còn đủ chỗ trống & tính sẵn giá theo km chặng đó
                from app.services.pricing import SegmentPricingService
                try:
                    seg = SegmentPricingService.measure_segment_on_trip(t, origin_lat, origin_lng, dest_lat, dest_lng)
                    if not include_past and driver_id is None:
                        avail_seg = SegmentPricingService.available_seats_for_segment(t, seg["start_pct"], seg["end_pct"])
                        if avail_seg < min_seats:
                            continue
                    fare_seg = SegmentPricingService.calculate_trip_booking_fare(
                        t, seg["segment_km"], seg["ratio"], 1, "SHARED", settings
                    )
                    match_info["segment_km"] = seg["segment_km"]
                    match_info["segment_unit_price"] = fare_seg["unit_price"]
                except HTTPException:
                    continue
            elif has_o_geo:
                d1 = haversine_km(origin_lat, origin_lng, t.origin_lat, t.origin_lng)
                pts = decode_polyline(t.route_polyline or "")
                _, d_line = nearest_vertex(pts, origin_lat, origin_lng) if pts else (0, d1)
                best = min(d1, d_line)
                if best > r_km:
                    continue
                match_info = {"type": "ENDPOINT" if d1 <= r_km else "CORRIDOR", "pickup_distance_km": round(best, 2), "drop_distance_km": None}
            elif has_d_geo:
                d2 = haversine_km(dest_lat, dest_lng, t.dest_lat, t.dest_lng)
                pts = decode_polyline(t.route_polyline or "")
                _, d_line = nearest_vertex(pts, dest_lat, dest_lng) if pts else (0, d2)
                best = min(d2, d_line)
                if best > r_km:
                    continue
                match_info = {"type": "ENDPOINT" if d2 <= r_km else "CORRIDOR", "pickup_distance_km": None, "drop_distance_km": round(best, 2)}
            else:
                if o_norm and o_norm not in (t.origin_norm or normalize_text(t.origin_name)):
                    continue
                if d_norm and d_norm not in (t.dest_norm or normalize_text(t.dest_name)):
                    continue
                if o_norm or d_norm:
                    match_info = {"type": "TEXT", "pickup_distance_km": None, "drop_distance_km": None}

            matched.append((t, match_info))

        # Sắp xếp
        if sort == "price_asc":
            matched.sort(key=lambda x: (x[0].price_per_seat, x[0].departure_time))
        elif sort == "rating_desc":
            matched.sort(key=lambda x: (-(x[0].driver.rating_avg if x[0].driver else 0), x[0].departure_time))
        elif sort == "distance_asc":
            matched.sort(key=lambda x: (
                ((x[1] or {}).get("pickup_distance_km") or 999) + ((x[1] or {}).get("drop_distance_km") or 0),
                x[0].departure_time,
            ))
        else:
            matched.sort(key=lambda x: x[0].departure_time, reverse=(include_past or driver_id is not None))

        total = len(matched)
        start_i = max(0, (page - 1) * page_size)
        page_items = matched[start_i:start_i + page_size]

        items_out = []
        for t, mi in page_items:
            t.match = mi  # gắn tạm cho serialization TripSearchItem
            items_out.append(t)

        return {
            "items": items_out,
            "total": total,
            "page": page,
            "page_size": page_size,
            "applied_radius_km": r_km if (has_o_geo or has_d_geo) else None,
        }

    @staticmethod
    def my_trips(db: Session, driver: User) -> List[Trip]:
        ExpiryService.sweep(db)
        from app.models.entities import Review
        trips = (
            db.query(Trip)
            .options(
                joinedload(Trip.driver),
                joinedload(Trip.vehicle),
                joinedload(Trip.bookings).joinedload(Booking.passenger),
                joinedload(Trip.bookings).joinedload(Booking.reviews).joinedload(Review.reviewer),
            )
            .filter(Trip.driver_id == driver.id)
            .all()
        )
        for t in trips:
            t.pending_count = sum(1 for b in t.bookings if b.status == "PENDING")
            t.confirmed_count = sum(1 for b in t.bookings if b.status in ("CONFIRMED", "COMPLETED"))
            # Sắp xếp hành khách trong chuyến: PENDING -> CONFIRMED -> COMPLETED -> khác
            order_b = {"PENDING": 0, "CONFIRMED": 1, "COMPLETED": 2, "NO_SHOW": 3, "REJECTED": 4, "CANCELLED": 5, "EXPIRED": 6}
            t.bookings.sort(key=lambda b: (order_b.get(b.status, 9), b.created_at))

        # Sắp xếp chuyến theo thời gian thực hiện:
        # 1. IN_PROGRESS (đang chạy) lên đầu
        # 2. OPEN / FULL (sắp khởi hành) xếp theo departure_time TĂNG DẦN (chuyến gần nhất trước)
        # 3. COMPLETED / CANCELLED / EXPIRED xếp theo departure_time GIẢM DẦN (mới nhất trước)
        def _sort_key(t: Trip):
            if t.status == "IN_PROGRESS":
                return (0, t.departure_time.timestamp())
            if t.status in ("OPEN", "FULL"):
                return (1, t.departure_time.timestamp())
            return (2, -t.departure_time.timestamp())

        trips.sort(key=_sort_key)
        return trips

    @staticmethod
    def get_live(db: Session, trip_id: int) -> dict:
        t = TripController.get_trip(db, trip_id)
        delay_min = 0.0
        if t.initial_eta_at and t.eta_at:
            delay_min = round((t.eta_at - t.initial_eta_at).total_seconds() / 60.0, 1)
        return {
            "trip_id": t.id,
            "status": t.status,
            "lat": t.last_lat,
            "lng": t.last_lng,
            "position_at": t.last_position_at,
            "started_at": t.started_at,
            "initial_eta_at": t.initial_eta_at,
            "eta_at": t.eta_at,
            "remaining_duration_sec": t.remaining_duration_sec,
            "progress_pct": t.progress_pct,
            "delay_minutes": delay_min,
            "arrived_at": t.arrived_at,
        }
