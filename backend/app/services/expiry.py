"""Dịch vụ hết hạn tự động (chuyến quá giờ chưa chạy & yêu cầu đặt chỗ quá hạn phản hồi)."""
from datetime import timedelta
from sqlalchemy.orm import Session

from app.core.config import utcnow
from app.models.entities import Booking, RideRequest, Trip
from app.services.notifications import NotificationService
from app.services.settings_service import SettingsService


class ExpiryService:
    @staticmethod
    def sweep(db: Session) -> dict:
        """Quét và chuyển trạng thái hết hạn cho các bản ghi quá hạn. An toàn khi gọi lặp lại."""
        now = utcnow()
        settings = SettingsService.all(db)
        grace = timedelta(minutes=settings["trip_expire_grace_minutes"])

        expired_trips = 0
        expired_bookings = 0

        # 1. Chuyến OPEN / FULL quá giờ khởi hành + grace mà chưa bấm Bắt đầu -> EXPIRED
        trips = (
            db.query(Trip)
            .filter(Trip.status.in_(("OPEN", "FULL")), Trip.departure_time < (now - grace))
            .all()
        )
        notify_queue = []
        for t in trips:
            t.status = "EXPIRED"
            t.cancel_reason = "Quá giờ khởi hành nhưng tài xế chưa bắt đầu chuyến"
            expired_trips += 1
            for b in t.bookings:
                if b.status in ("PENDING", "CONFIRMED"):
                    b.status = "EXPIRED"
                    b.cancelled_by = "SYSTEM"
                    b.cancel_reason = "Chuyến đi đã quá giờ khởi hành"
                    expired_bookings += 1
                    notify_queue.append((
                        b.passenger_id,
                        "trip_expired",
                        f"Chuyến #{t.id} đã hết hạn",
                        f"Chuyến {t.origin_name} → {t.dest_name} đã quá giờ khởi hành.",
                        "/bookings",
                    ))
            notify_queue.append((
                t.driver_id,
                "trip_expired",
                f"Chuyến #{t.id} đã tự động hết hạn",
                "Chuyến xe đã quá thời gian khởi hành mà chưa được bắt đầu.",
                "/bookings",
            ))

        # 2. Booking PENDING quá expires_at -> EXPIRED
        pending_exp = (
            db.query(Booking)
            .filter(Booking.status == "PENDING", Booking.expires_at.isnot(None), Booking.expires_at < now)
            .all()
        )
        for b in pending_exp:
            b.status = "EXPIRED"
            b.cancelled_by = "SYSTEM"
            b.cancel_reason = "Yêu cầu đặt chỗ hết hạn phản hồi"
            expired_bookings += 1
            notify_queue.append((
                b.passenger_id,
                "booking_expired",
                f"Yêu cầu đặt chỗ #{b.id} hết hạn",
                "Tài xế không phản hồi trong thời gian quy định.",
                "/bookings",
            ))

        # 3. Tin tìm xe quá depart_to -> EXPIRED
        db.query(RideRequest).filter(
            RideRequest.status == "OPEN", RideRequest.depart_to < now
        ).update({RideRequest.status: "EXPIRED"}, synchronize_session=False)

        if expired_trips or expired_bookings:
            db.commit()
            for uid, ntype, title, body, link in notify_queue:
                NotificationService.notify(db, uid, ntype, title, body, link)
        else:
            db.commit()

        # 4. Quét các chuyến sắp khởi hành (trong vòng 45 phút tới) hoặc đang chạy sắp tới đích để phát thông báo vào khung Chat
        try:
            from app.services.chat_and_requests import ChatService
            soon_window = now + timedelta(minutes=45)
            active_trips = (
                db.query(Trip)
                .filter(
                    ((Trip.status.in_(("OPEN", "FULL"))) & (Trip.departure_time >= now - timedelta(minutes=5)) & (Trip.departure_time <= soon_window))
                    | (Trip.status == "IN_PROGRESS")
                )
                .all()
            )
            for at in active_trips:
                ChatService.check_and_emit_auto_alerts_for_trip(db, at)
        except Exception:
            pass

        return {"expired_trips": expired_trips, "expired_bookings": expired_bookings}
