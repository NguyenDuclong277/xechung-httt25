"""Nghiệp vụ Đặt chỗ, Duyệt/Từ chối (có khóa chống bán quá ghế), Hủy kèm lý do, Thanh toán & Đánh giá 2 chiều."""
from datetime import timedelta
from typing import List

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.orm import Session, joinedload

from app.core.config import fmt_vn, utcnow
from app.core.geo import decode_polyline, haversine_km, nearest_vertex
from app.models.entities import ACTIVE_BOOKING_STATUSES, ACTIVE_TRIP_STATUSES, Booking, Review, Trip, User
from app.schemas.dto import BookingCreate, BookingQuoteOut, BookingQuoteRequest, ReviewCreate
from app.services.expiry import ExpiryService
from app.services.notifications import NotificationService
from app.services.pricing import SegmentPricingService
from app.services.settings_service import SettingsService


class BookingController:
    @staticmethod
    def _lock_trip(db: Session, trip_id: int) -> Trip:
        """Khóa dòng Trip (SQL Server UPDLOCK/ROWLOCK hoặc PostgreSQL FOR UPDATE) để chống race condition."""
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
        return trip

    @staticmethod
    def _check_passenger_overlap(db: Session, passenger_id: int, trip: Trip) -> None:
        """BR3.8: Hành khách không được đặt 2 chuyến trùng giờ."""
        end_utc = trip.planned_end
        pad = timedelta(minutes=15)
        existing = (
            db.query(Booking)
            .join(Trip, Booking.trip_id == Trip.id)
            .filter(
                Booking.passenger_id == passenger_id,
                Booking.status.in_(ACTIVE_BOOKING_STATUSES),
                Trip.status.in_(ACTIVE_TRIP_STATUSES),
                Trip.id != trip.id,
            )
            .all()
        )
        for b in existing:
            ot = b.trip
            ot_end = ot.planned_end
            if trip.departure_time < (ot_end + pad) and (end_utc + pad) > ot.departure_time:
                raise HTTPException(
                    400,
                    f"Giờ chuyến này bị trùng với đặt chỗ #{b.id} (Chuyến #{ot.id} lúc {fmt_vn(ot.departure_time, True)})",
                )

    @staticmethod
    def _enrich_contacts(booking: Booking, viewer: User) -> Booking:
        """Chỉ hiện SĐT khi booking đã CONFIRMED/COMPLETED và người xem là một trong hai bên."""
        can_see_phone = booking.status in ("CONFIRMED", "COMPLETED")
        if booking.trip and booking.trip.driver:
            d = booking.trip.driver
            booking.driver_contact = {
                "id": d.id,
                "full_name": d.full_name,
                "department": d.department,
                "avatar_url": d.avatar_url,
                "rating_avg": d.rating_avg,
                "rating_count": d.rating_count,
                "pax_rating_avg": d.pax_rating_avg,
                "pax_rating_count": d.pax_rating_count,
                "phone": d.phone if can_see_phone else None,
            }
        if booking.passenger and not (can_see_phone or viewer.id == booking.passenger_id or viewer.role == "ADMIN"):
            # Ẩn SĐT khách khi chưa CONFIRMED (trả về dict/clone nhẹ không mutate DB)
            p = booking.passenger
            booking.passenger = {
                "id": p.id, "full_name": p.full_name, "department": p.department, "avatar_url": p.avatar_url,
                "rating_avg": p.rating_avg, "rating_count": p.rating_count,
                "pax_rating_avg": p.pax_rating_avg, "pax_rating_count": p.pax_rating_count,
                "phone": None,
            }
        # Danh sách hành khách đi cùng chuyến (đã được duyệt) để khách biết bạn đồng hành trong chuyến
        co_pax = []
        if booking.trip and getattr(booking.trip, "bookings", None):
            for ob in booking.trip.bookings:
                if ob.status in ("CONFIRMED", "COMPLETED") and ob.passenger:
                    co_pax.append({
                        "id": ob.passenger.id,
                        "full_name": ob.passenger.full_name,
                        "seats_booked": ob.seats_booked,
                        "booking_mode": ob.booking_mode or "SHARED",
                        "segment_km": ob.segment_km,
                        "pickup_name": ob.pickup_name,
                        "dropoff_name": ob.dropoff_name,
                        "pax_rating_avg": ob.passenger.pax_rating_avg,
                    })
        booking.co_passengers = co_pax
        return booking

    @staticmethod
    def get_detail(db: Session, booking_id: int) -> Booking:
        b = (
            db.query(Booking)
            .options(
                joinedload(Booking.passenger),
                joinedload(Booking.trip).joinedload(Trip.driver),
                joinedload(Booking.trip).joinedload(Trip.vehicle),
                joinedload(Booking.trip).joinedload(Trip.bookings).joinedload(Booking.passenger),
                joinedload(Booking.reviews).joinedload(Review.reviewer),
            )
            .filter(Booking.id == booking_id)
            .first()
        )
        if not b:
            raise HTTPException(404, "Không tìm thấy phiếu đặt chỗ")
        return b

    @staticmethod
    def _check_stop_detour(trip, lat, lng, max_detour: float, label: str, fallback) -> None:
        """Dùng chung khi tạo và khi sửa điểm đón/trả: không được nằm quá xa lộ trình."""
        if lat is None or lng is None:
            return
        pts = decode_polyline(trip.route_polyline or "")
        d = (
            nearest_vertex(pts, lat, lng)[1]
            if len(pts) >= 2
            else haversine_km(lat, lng, fallback[0], fallback[1])
        )
        if d > max_detour:
            raise HTTPException(400, f"Điểm {label} cách lộ trình {d:.1f} km (tối đa {max_detour} km)")

    @staticmethod
    def quote_booking(db: Session, payload: BookingQuoteRequest) -> BookingQuoteOut:
        """Tính báo giá trực tiếp theo số km thực tế của chặng Điểm đón -> Điểm trả trên chuyến xe."""
        trip = (
            db.query(Trip)
            .options(joinedload(Trip.bookings))
            .filter(Trip.id == payload.trip_id)
            .first()
        )
        if not trip:
            raise HTTPException(404, "Không tìm thấy chuyến xe")
        settings = SettingsService.all(db)
        mode = (payload.booking_mode or "SHARED").upper()
        seg = SegmentPricingService.measure_segment_on_trip(
            trip, payload.pickup_lat, payload.pickup_lng, payload.dropoff_lat, payload.dropoff_lng
        )
        avail = SegmentPricingService.available_seats_for_segment(
            trip, seg["start_pct"], seg["end_pct"], booking_mode=mode
        )
        seats_req = trip.total_seats if mode == "CHARTER" else payload.seats_booked
        can_book = (
            trip.status in ("OPEN", "FULL")
            and trip.departure_time > utcnow()
            and avail >= seats_req
            and seats_req > 0
        )
        fare = SegmentPricingService.calculate_trip_booking_fare(
            trip, seg["segment_km"], seg["ratio"], payload.seats_booked, mode, settings
        )
        return BookingQuoteOut(
            trip_id=trip.id,
            booking_mode=mode,
            seats_booked=trip.total_seats if mode == "CHARTER" else payload.seats_booked,
            segment_km=seg["segment_km"],
            trip_km=seg["trip_km"],
            ratio=seg["ratio"],
            start_pct=seg["start_pct"],
            end_pct=seg["end_pct"],
            available_seats_on_segment=avail,
            can_book_segment=can_book,
            unit_price=fare["unit_price"],
            total_price=fare["total_price"],
            full_route_compare_price=fare["full_route_compare_price"],
            saved_vs_full_route=fare["saved_vs_full_route"],
        )

    @staticmethod
    def request_booking(db: Session, passenger: User, payload: BookingCreate) -> Booking:
        ExpiryService.sweep(db)
        settings = SettingsService.all(db)
        now = utcnow()

        trip = BookingController._lock_trip(db, payload.trip_id)
        if trip.driver_id == passenger.id:
            raise HTTPException(400, "Bạn là Tài xế của chuyến xe này, không thể tự đặt chỗ")
        if trip.status not in ("OPEN", "FULL") or trip.departure_time <= now:
            raise HTTPException(
                400,
                f"Chuyến xe không thể đặt (Trạng thái: {trip.status})",
            )

        dup = (
            db.query(Booking)
            .filter(
                Booking.trip_id == trip.id,
                Booking.passenger_id == passenger.id,
                Booking.status.in_(ACTIVE_BOOKING_STATUSES),
            )
            .first()
        )
        if dup:
            raise HTTPException(400, "Bạn đã có một đặt chỗ đang hoạt động trên chuyến xe này")

        BookingController._check_passenger_overlap(db, passenger.id, trip)

        # Kiểm tra điểm đón/trả không quá xa lộ trình (nếu có tọa độ)
        max_detour = settings["max_pickup_detour_km"]
        BookingController._check_stop_detour(
            trip, payload.pickup_lat, payload.pickup_lng, max_detour, "đón", (trip.origin_lat, trip.origin_lng)
        )
        BookingController._check_stop_detour(
            trip, payload.dropoff_lat, payload.dropoff_lng, max_detour, "trả", (trip.dest_lat, trip.dest_lng)
        )

        mode = (payload.booking_mode or "SHARED").upper()
        seg = SegmentPricingService.measure_segment_on_trip(
            trip, payload.pickup_lat, payload.pickup_lng, payload.dropoff_lat, payload.dropoff_lng
        )
        avail_seg = SegmentPricingService.available_seats_for_segment(
            trip, seg["start_pct"], seg["end_pct"], booking_mode=mode
        )
        seats_needed = trip.total_seats if mode == "CHARTER" else payload.seats_booked
        if avail_seg < seats_needed:
            if mode == "CHARTER":
                raise HTTPException(400, "Đoạn lộ trình này đã có hành khách ghép khác nên không thể đặt Bao nguyên chuyến")
            raise HTTPException(
                400,
                f"Đoạn lộ trình bạn chọn chỉ còn {avail_seg} chỗ trống (cần {seats_needed} chỗ)",
            )

        fare = SegmentPricingService.calculate_trip_booking_fare(
            trip, seg["segment_km"], seg["ratio"], payload.seats_booked, mode, settings
        )

        exp_limit = now + timedelta(hours=settings["booking_expiry_hours"])
        before_dep = trip.departure_time - timedelta(hours=1)
        expires_at = min(exp_limit, before_dep) if before_dep > now else trip.departure_time

        booking = Booking(
            trip_id=trip.id,
            passenger_id=passenger.id,
            seats_booked=seats_needed,
            total_price=fare["total_price"],
            booking_mode=mode,
            segment_km=seg["segment_km"],
            route_start_pct=seg["start_pct"],
            route_end_pct=seg["end_pct"],
            pickup_name=payload.pickup_name or trip.origin_name,
            pickup_lat=payload.pickup_lat if payload.pickup_lat is not None else trip.origin_lat,
            pickup_lng=payload.pickup_lng if payload.pickup_lng is not None else trip.origin_lng,
            dropoff_name=payload.dropoff_name or trip.dest_name,
            dropoff_lat=payload.dropoff_lat if payload.dropoff_lat is not None else trip.dest_lat,
            dropoff_lng=payload.dropoff_lng if payload.dropoff_lng is not None else trip.dest_lng,
            pickup_note=payload.pickup_note,
            status="PENDING",
            expires_at=expires_at,
        )
        db.add(booking)
        if trip.auto_accept:
            booking.status = "CONFIRMED"
            booking.confirmed_at = now
            booking.expires_at = None
            db.flush()
            db.refresh(trip)
            SegmentPricingService.sync_trip_capacity_state(trip)

        db.commit()

        from app.services.chat_and_requests import ALERT_PREFIX_BOOKING, ChatService
        pickup_short = (booking.pickup_name or trip.origin_name).split(",")[0]
        drop_short = (booking.dropoff_name or trip.dest_name).split(",")[0]
        if trip.auto_accept:
            NotificationService.notify(
                db, trip.driver_id, "booking_auto_confirmed",
                f"Khách {passenger.full_name} đã đặt {booking.seats_booked} ghế (Tự động duyệt)",
                f"Chuyến #{trip.id} còn {trip.available_seats} ghế trống.", "/bookings",
            )
            NotificationService.notify(
                db, passenger.id, "booking_confirmed",
                f"Đặt chỗ #{booking.id} đã được xác nhận tự động",
                f"Chuyến #{trip.id} ({trip.origin_name} → {trip.dest_name}).", "/bookings",
            )
            ChatService.emit_journey_alert(
                db,
                trip,
                passenger.id,
                ALERT_PREFIX_BOOKING,
                f"Đã xác nhận tự động {booking.seats_booked} ghế cho hành khách {passenger.full_name} (Đón tại {pickup_short} → Trả tại {drop_short}). Hai bên có thể nhắn tin trao đổi trực tiếp tại đây!",
            )
        else:
            NotificationService.notify(
                db, trip.driver_id, "booking_requested",
                f"Yêu cầu đặt {booking.seats_booked} ghế từ {passenger.full_name}",
                f"Chuyến #{trip.id}: {booking.pickup_name}", "/bookings",
            )
            ChatService.emit_journey_alert(
                db,
                trip,
                passenger.id,
                ALERT_PREFIX_BOOKING,
                f"Hành khách {passenger.full_name} đã gửi yêu cầu đặt {booking.seats_booked} ghế (Đón tại {pickup_short} → Trả tại {drop_short}).",
            )
        ChatService.check_and_emit_auto_alerts_for_trip(db, trip)

        return BookingController._enrich_contacts(BookingController.get_detail(db, booking.id), passenger)

    @staticmethod
    def update_booking(db: Session, booking_id: int, passenger: User, data) -> Booking:
        """Cho phép hành khách sửa điểm đón/trả, ghi chú hoặc số ghế của chỗ đã đặt (khi chuyến chưa khởi hành)."""
        b = BookingController.get_detail(db, booking_id)
        if b.passenger_id != passenger.id:
            raise HTTPException(403, "Bạn chỉ có thể chỉnh sửa đặt chỗ của chính mình")
        if b.status not in ("PENDING", "CONFIRMED"):
            raise HTTPException(400, f"Không thể sửa đặt chỗ ở trạng thái {b.status}")
        if b.trip.status not in ("OPEN", "FULL"):
            raise HTTPException(400, "Chuyến xe đã khởi hành hoặc kết thúc, không thể thay đổi chỗ")

        changes = data.model_dump(exclude_unset=True)
        trip = BookingController._lock_trip(db, b.trip_id)
        settings = SettingsService.all(db)

        for k in ("pickup_name", "pickup_lat", "pickup_lng", "dropoff_name", "dropoff_lat", "dropoff_lng", "pickup_note"):
            if k in changes and changes[k] is not None:
                setattr(b, k, changes[k].strip() if isinstance(changes[k], str) else changes[k])

        if any(k in changes for k in ("pickup_lat", "pickup_lng", "dropoff_lat", "dropoff_lng")):
            max_detour = settings["max_pickup_detour_km"]
            BookingController._check_stop_detour(
                trip, b.pickup_lat, b.pickup_lng, max_detour, "đón", (trip.origin_lat, trip.origin_lng)
            )
            BookingController._check_stop_detour(
                trip, b.dropoff_lat, b.dropoff_lng, max_detour, "trả", (trip.dest_lat, trip.dest_lng)
            )

        new_mode = (changes.get("booking_mode") or b.booking_mode or "SHARED").upper()
        seg = SegmentPricingService.measure_segment_on_trip(
            trip, b.pickup_lat, b.pickup_lng, b.dropoff_lat, b.dropoff_lng
        )
        raw_seats = int(changes["seats_booked"]) if ("seats_booked" in changes and changes["seats_booked"] is not None) else b.seats_booked
        needed_seats = trip.total_seats if new_mode == "CHARTER" else raw_seats

        avail_seg = SegmentPricingService.available_seats_for_segment(
            trip, seg["start_pct"], seg["end_pct"], booking_mode=new_mode, exclude_booking_id=b.id
        )
        if avail_seg < needed_seats:
            raise HTTPException(400, f"Đoạn lộ trình này chỉ còn {avail_seg} chỗ trống")

        fare = SegmentPricingService.calculate_trip_booking_fare(
            trip, seg["segment_km"], seg["ratio"], raw_seats, new_mode, settings
        )
        b.booking_mode = new_mode
        b.seats_booked = needed_seats
        b.segment_km = seg["segment_km"]
        b.route_start_pct = seg["start_pct"]
        b.route_end_pct = seg["end_pct"]
        b.total_price = fare["total_price"]

        db.flush()
        db.refresh(trip)
        SegmentPricingService.sync_trip_capacity_state(trip)
        db.commit()
        return BookingController._enrich_contacts(BookingController.get_detail(db, b.id), passenger)

    @staticmethod
    def approve(db: Session, booking_id: int, driver: User) -> Booking:
        ExpiryService.sweep(db)
        b = BookingController.get_detail(db, booking_id)
        if b.trip.driver_id != driver.id and driver.role != "ADMIN":
            raise HTTPException(403, "Chỉ tài xế của chuyến xe mới có quyền duyệt đặt chỗ")
        if b.status != "PENDING":
            raise HTTPException(400, f"Không thể duyệt yêu cầu đang ở trạng thái {b.status}")

        trip = BookingController._lock_trip(db, b.trip_id)
        if trip.status not in ("OPEN", "FULL"):
            raise HTTPException(400, f"Chuyến xe đang ở trạng thái {trip.status}, không thể nhận thêm khách")

        b_in_trip = next((x for x in trip.bookings if x.id == b.id), b)
        s_pct = float(b_in_trip.route_start_pct if b_in_trip.route_start_pct is not None else 0.0)
        e_pct = float(b_in_trip.route_end_pct if b_in_trip.route_end_pct is not None else 100.0)
        mode = (b_in_trip.booking_mode or "SHARED").upper()
        avail_seg = SegmentPricingService.available_seats_for_segment(
            trip, s_pct, e_pct, booking_mode=mode, exclude_booking_id=b.id
        )
        if avail_seg < b_in_trip.seats_booked:
            raise HTTPException(400, "Số chỗ trống trên đoạn lộ trình này không đủ để xác nhận yêu cầu")

        b_in_trip.status = "CONFIRMED"
        b_in_trip.confirmed_at = utcnow()
        b_in_trip.expires_at = None
        db.flush()
        SegmentPricingService.sync_trip_capacity_state(trip)
        db.commit()

        from app.services.chat_and_requests import ALERT_PREFIX_BOOKING, ChatService
        pickup_short = (b.pickup_name or trip.origin_name).split(",")[0]
        NotificationService.notify(
            db, b.passenger_id, "booking_confirmed",
            f"Đặt chỗ #{b.id} đã được tài xế duyệt!",
            f"Chuyến #{trip.id} lúc {fmt_vn(trip.departure_time, True)}. Bạn đã có thể xem SĐT tài xế.",
            "/bookings",
        )
        ChatService.emit_journey_alert(
            db,
            trip,
            b.passenger_id,
            ALERT_PREFIX_BOOKING,
            f"Tài xế đã xác nhận giữ {b.seats_booked} ghế cho bạn (Điểm đón: {pickup_short}, khởi hành lúc {fmt_vn(trip.departure_time)}). Hai bên đã có thể gọi điện hoặc nhắn tin hẹn điểm đón!",
        )
        ChatService.check_and_emit_auto_alerts_for_trip(db, trip)
        return BookingController._enrich_contacts(BookingController.get_detail(db, b.id), driver)

    @staticmethod
    def reject(db: Session, booking_id: int, driver: User, reason: str) -> Booking:
        b = BookingController.get_detail(db, booking_id)
        if b.trip.driver_id != driver.id and driver.role != "ADMIN":
            raise HTTPException(403, "Chỉ tài xế của chuyến xe mới có quyền từ chối")
        if b.status != "PENDING":
            raise HTTPException(400, f"Chỉ từ chối được yêu cầu đang PENDING (hiện tại: {b.status})")

        b.status = "REJECTED"
        b.cancelled_by = "DRIVER"
        b.cancel_reason = reason.strip()
        b.expires_at = None
        db.commit()

        NotificationService.notify(
            db, b.passenger_id, "booking_rejected",
            f"Yêu cầu đặt chỗ #{b.id} bị từ chối",
            f"Lý do: {b.cancel_reason}", "/bookings",
        )
        return BookingController._enrich_contacts(BookingController.get_detail(db, b.id), driver)

    @staticmethod
    def cancel(db: Session, booking_id: int, actor: User, reason: str) -> Booking:
        settings = SettingsService.all(db)
        now = utcnow()
        b = BookingController.get_detail(db, booking_id)
        is_driver = b.trip.driver_id == actor.id
        is_passenger = b.passenger_id == actor.id
        is_admin = actor.role == "ADMIN" and not is_driver and not is_passenger
        if not (is_driver or is_passenger or actor.role == "ADMIN"):
            raise HTTPException(403, "Bạn không có quyền hủy đặt chỗ này")
        if b.status not in ("PENDING", "CONFIRMED"):
            raise HTTPException(400, f"Không thể hủy đặt chỗ đang ở trạng thái {b.status}")
        if b.trip.status in ("IN_PROGRESS", "COMPLETED"):
            raise HTTPException(400, "Chuyến xe đang chạy hoặc đã hoàn thành, không thể hủy đặt chỗ")

        was_confirmed = b.status == "CONFIRMED"
        trip = BookingController._lock_trip(db, b.trip_id)
        b_in_trip = next((x for x in trip.bookings if x.id == b.id), b)
        if was_confirmed and (trip.departure_time - now) < timedelta(hours=settings["late_cancel_hours"]):
            b_in_trip.is_late_cancel = True

        b_in_trip.status = "CANCELLED"
        b_in_trip.cancelled_by = "ADMIN" if is_admin else ("DRIVER" if is_driver else "PASSENGER")
        b_in_trip.cancel_reason = reason.strip()
        b_in_trip.expires_at = None
        if was_confirmed:
            db.flush()
            SegmentPricingService.sync_trip_capacity_state(trip)
        db.commit()

        actor_label = "Quản trị viên" if is_admin else ("Tài xế" if is_driver else "Hành khách")
        target_ids = (
            [b.passenger_id, b.trip.driver_id]
            if is_admin
            else [b.passenger_id if is_driver else b.trip.driver_id]
        )
        for target_id in target_ids:
            NotificationService.notify(
                db, target_id, "booking_cancelled",
                f"Đặt chỗ #{b.id} đã bị hủy bởi {actor_label}",
                f"Lý do: {b.cancel_reason}", "/bookings",
            )
        return BookingController._enrich_contacts(BookingController.get_detail(db, b.id), actor)

    @staticmethod
    def mark_no_show(db: Session, booking_id: int, driver: User) -> Booking:
        b = BookingController.get_detail(db, booking_id)
        if b.trip.driver_id != driver.id and driver.role != "ADMIN":
            raise HTTPException(403, "Chỉ tài xế mới có quyền đánh dấu vắng mặt")
        if b.status not in ("CONFIRMED", "COMPLETED") or b.trip.status not in ("IN_PROGRESS", "COMPLETED"):
            raise HTTPException(400, "Chỉ đánh dấu vắng mặt khi chuyến đang chạy hoặc đã kết thúc")
        b.status = "NO_SHOW"
        db.commit()
        NotificationService.notify(
            db, b.passenger_id, "booking_noshow",
            f"Bạn được đánh dấu vắng mặt ở chuyến #{b.trip_id}",
            "Tài xế ghi nhận không gặp khách tại điểm đón.", "/bookings",
        )
        return BookingController._enrich_contacts(BookingController.get_detail(db, b.id), driver)

    @staticmethod
    def mark_paid(db: Session, booking_id: int, driver: User) -> Booking:
        b = BookingController.get_detail(db, booking_id)
        if b.trip.driver_id != driver.id and driver.role != "ADMIN":
            raise HTTPException(403, "Chỉ tài xế mới xác nhận đã nhận chi phí chia sẻ")
        if b.status not in ("CONFIRMED", "COMPLETED"):
            raise HTTPException(400, "Chỉ xác nhận thanh toán cho đặt chỗ đã duyệt/hoàn thành")
        b.is_paid = True
        b.paid_at = utcnow()
        db.commit()
        return BookingController._enrich_contacts(BookingController.get_detail(db, b.id), driver)

    @staticmethod
    def my_bookings(db: Session, passenger: User) -> List[Booking]:
        ExpiryService.sweep(db)
        rows = (
            db.query(Booking)
            .options(
                joinedload(Booking.passenger),
                joinedload(Booking.trip).joinedload(Trip.driver),
                joinedload(Booking.trip).joinedload(Trip.vehicle),
                joinedload(Booking.trip).joinedload(Trip.bookings).joinedload(Booking.passenger),
                joinedload(Booking.reviews).joinedload(Review.reviewer),
            )
            .filter(Booking.passenger_id == passenger.id)
            .all()
        )
        # Sắp xếp theo thứ tự thời gian thực hiện chuyến đi:
        # 1. Chuyến đang chạy (IN_PROGRESS)
        # 2. Đặt chỗ đang hoạt động (CONFIRMED, PENDING) có chuyến sắp đi -> departure_time TĂNG DẦN
        # 3. Đã hoàn thành / Đã hủy / Từ chối -> departure_time GIẢM DẦN
        def _b_sort(b: Booking):
            dep_ts = b.trip.departure_time.timestamp() if b.trip and b.trip.departure_time else 0.0
            if b.status == "CONFIRMED" and b.trip and b.trip.status == "IN_PROGRESS":
                return (0, dep_ts)
            if b.status in ("CONFIRMED", "PENDING") and b.trip and b.trip.status in ("OPEN", "FULL"):
                return (1, dep_ts)
            return (2, -dep_ts)

        rows.sort(key=_b_sort)
        return [BookingController._enrich_contacts(b, passenger) for b in rows]

    @staticmethod
    def driver_requests(db: Session, driver: User, trip_id: int = None) -> List[Booking]:
        ExpiryService.sweep(db)
        q = (
            db.query(Booking)
            .join(Trip, Booking.trip_id == Trip.id)
            .options(
                joinedload(Booking.passenger),
                joinedload(Booking.trip).joinedload(Trip.driver),
                joinedload(Booking.trip).joinedload(Trip.vehicle),
                joinedload(Booking.reviews).joinedload(Review.reviewer),
            )
            .filter(Trip.driver_id == driver.id)
        )
        if trip_id is not None:
            q = q.filter(Booking.trip_id == trip_id)
        rows = q.order_by(Booking.created_at.desc()).all()
        return [BookingController._enrich_contacts(b, driver) for b in rows]

    @staticmethod
    def submit_review(db: Session, reviewer: User, payload: ReviewCreate) -> Review:
        b = BookingController.get_detail(db, payload.booking_id)
        if b.trip.status != "COMPLETED" or b.status != "COMPLETED":
            raise HTTPException(400, "Chỉ được đánh giá sau khi chuyến đi đã hoàn thành (COMPLETED)")

        is_passenger = b.passenger_id == reviewer.id
        is_driver = b.trip.driver_id == reviewer.id
        if not (is_passenger or is_driver):
            raise HTTPException(403, "Bạn không tham gia đặt chỗ này")

        dup = db.query(Review).filter(Review.booking_id == b.id, Review.reviewer_id == reviewer.id).first()
        if dup:
            raise HTTPException(400, "Bạn đã đánh giá lượt đi này rồi")

        reviewee_id = b.trip.driver_id if is_passenger else b.passenger_id
        reviewee = db.query(User).filter(User.id == reviewee_id).first()
        reviewee.apply_rating(payload.rating, as_driver=is_passenger)

        rev = Review(
            trip_id=b.trip_id,
            booking_id=b.id,
            reviewer_id=reviewer.id,
            reviewee_id=reviewee_id,
            reviewer_role="PASSENGER" if is_passenger else "DRIVER",
            rating=payload.rating,
            comment=payload.comment,
        )
        db.add(rev)
        db.commit()
        db.refresh(rev)
        NotificationService.notify(
            db, reviewee_id, "review_received",
            f"Bạn nhận được đánh giá {payload.rating} sao",
            payload.comment or "Cảm ơn bạn đã tham gia chuyến đi!", "/bookings",
        )
        return rev
