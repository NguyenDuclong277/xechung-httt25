"""Dịch vụ Tin nhắn nội bộ 1-1 giữa Tài xế và Hành khách, tích hợp thông báo xe chuẩn bị khởi hành & chuẩn bị kết thúc."""
from datetime import timedelta
from typing import List, Optional

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.config import fmt_vn, iso_utc, utcnow
from app.models.entities import Booking, Conversation, Message, RideRequest, Trip, User
from app.services.notifications import NotificationService
from app.services.realtime import hub
from app.services.settings_service import SettingsService


ALERT_PREFIX_DEPARTING = "[THÔNG BÁO HÀNH TRÌNH · CHUẨN BỊ KHỞI HÀNH]"
ALERT_PREFIX_STARTED = "[THÔNG BÁO HÀNH TRÌNH · XE ĐÃ KHỞI HÀNH]"
ALERT_PREFIX_AT_PICKUP = "[THÔNG BÁO HÀNH TRÌNH · ĐÃ TỚI ĐIỂM ĐÓN]"
ALERT_PREFIX_ARRIVING = "[THÔNG BÁO HÀNH TRÌNH · CHUẨN BỊ KẾT THÚC]"
ALERT_PREFIX_COMPLETED = "[THÔNG BÁO HÀNH TRÌNH · ĐÃ ĐẾN NƠI]"
ALERT_PREFIX_BOOKING = "[THÔNG BÁO HÀNH TRÌNH · ĐẶT CHỖ]"
ALERT_PREFIX_PAX_PICKUP = "[THÔNG BÁO HÀNH TRÌNH · KHÁCH ĐÃ RA ĐIỂM ĐÓN]"
ALERT_PREFIX_PAX_WAIT = "[THÔNG BÁO HÀNH TRÌNH · KHÁCH XIN CHỜ ÍT PHÚT]"
ALERT_PREFIX_PAX_READY_DROP = "[THÔNG BÁO HÀNH TRÌNH · KHÁCH SẴN SÀNG XUỐNG XE]"


class ChatService:
    @staticmethod
    def _is_readonly(trip: Trip, settings: dict) -> bool:
        if trip.status in ("COMPLETED", "CANCELLED", "EXPIRED"):
            anchor = trip.arrived_at or trip.updated_at or trip.departure_time
            if utcnow() > anchor + timedelta(days=settings["chat_readonly_days"]):
                return True
        return False

    @staticmethod
    def _get_latest_booking(db: Session, trip_id: int, passenger_id: int) -> Optional[Booking]:
        return (
            db.query(Booking)
            .filter(Booking.trip_id == trip_id, Booking.passenger_id == passenger_id)
            .order_by(Booking.id.desc())
            .first()
        )

    @staticmethod
    def _has_booking(db: Session, trip_id: int, passenger_id: int) -> bool:
        return (
            db.query(Booking)
            .filter(Booking.trip_id == trip_id, Booking.passenger_id == passenger_id)
            .count()
            > 0
        )

    @staticmethod
    def ensure_conversation(db: Session, trip_id: int, driver_id: int, passenger_id: int) -> Conversation:
        conv = (
            db.query(Conversation)
            .filter(Conversation.trip_id == trip_id, Conversation.passenger_id == passenger_id)
            .first()
        )
        if conv:
            return conv
        conv = Conversation(
            trip_id=trip_id,
            passenger_id=passenger_id,
            driver_id=driver_id,
            last_message_at=utcnow(),
        )
        db.add(conv)
        try:
            db.commit()
        except IntegrityError:
            # Hai request đồng thời cùng (trip_id, passenger_id): bản ghi va chạm unique constraint.
            db.rollback()
            existing = (
                db.query(Conversation)
                .filter(Conversation.trip_id == trip_id, Conversation.passenger_id == passenger_id)
                .first()
            )
            if existing:
                return existing
            raise
        db.refresh(conv)
        return conv

    @staticmethod
    def get_or_create_conversation(
        db: Session, trip_id: int, actor: User, passenger_id: Optional[int] = None
    ) -> Conversation:
        trip = db.query(Trip).filter(Trip.id == trip_id).first()
        if not trip:
            raise HTTPException(404, "Không tìm thấy chuyến xe")

        if actor.id == trip.driver_id:
            if not passenger_id or passenger_id == trip.driver_id:
                raise HTTPException(400, "Tài xế cần chỉ định hành khách để mở hội thoại")
            pax_id = passenger_id
        else:
            pax_id = actor.id

        conv = ChatService.ensure_conversation(db, trip_id, trip.driver_id, pax_id)
        conv.last_message_at = utcnow()
        db.commit()
        db.refresh(conv)
        return conv

    @staticmethod
    def serialize_conversation(db: Session, conv_id: int, viewer: User) -> dict:
        settings = SettingsService.all(db)
        c = ChatService._load_conv(db, conv_id, viewer)
        last_msg = (
            db.query(Message)
            .filter(Message.conversation_id == c.id)
            .order_by(Message.sent_at.desc(), Message.id.desc())
            .first()
        )
        unread = (
            db.query(Message)
            .filter(Message.conversation_id == c.id, Message.receiver_id == viewer.id, Message.is_read == False)  # noqa: E712
            .count()
        )
        is_driver = viewer.id == c.driver_id
        other = c.passenger if is_driver else c.driver
        bk = ChatService._get_latest_booking(db, c.trip_id, c.passenger_id)
        can_see_phone = bool(bk and bk.status in ("CONFIRMED", "COMPLETED"))
        veh = c.trip.vehicle if c.trip else None
        veh_str = f"{veh.brand} {veh.model} · {veh.license_plate}" if veh else None

        return {
            "id": c.id,
            "trip_id": c.trip_id,
            "trip_status": c.trip.status,
            "origin_name": c.trip.origin_name,
            "dest_name": c.trip.dest_name,
            "departure_time": c.trip.departure_time,
            "other_user": other,
            "other_phone": other.phone if (other and can_see_phone) else None,
            "vehicle_info": veh_str,
            "my_role": "DRIVER" if is_driver else "PASSENGER",
            "booking_status": bk.status if bk else None,
            "seats_booked": bk.seats_booked if bk else None,
            "total_price": bk.total_price if bk else None,
            "pickup_name": (bk.pickup_name if bk and bk.pickup_name else c.trip.origin_name),
            "dropoff_name": (bk.dropoff_name if bk and bk.dropoff_name else c.trip.dest_name),
            "pickup_eta_at": bk.pickup_eta_at if bk else None,
            "eta_at": c.trip.eta_at or c.trip.initial_eta_at,
            "planned_arrival_time": c.trip.planned_arrival_time,
            "progress_pct": c.trip.progress_pct or 0.0,
            "remaining_duration_sec": c.trip.remaining_duration_sec,
            "last_message": last_msg,
            "unread_count": unread,
            "last_message_at": c.last_message_at,
            "is_readonly": ChatService._is_readonly(c.trip, settings),
            "has_booking": bk is not None,
        }

    @staticmethod
    def emit_journey_alert(
        db: Session,
        trip: Trip,
        passenger_id: int,
        prefix: str,
        body: str,
        dedupe_prefix: Optional[str] = None,
        notify_type: Optional[str] = None,
        notify_title: Optional[str] = None,
        also_notify_driver: bool = False,
        sender_id: Optional[int] = None,
    ) -> Optional[Message]:
        """
        Gửi tin nhắn thông báo hành trình trực tiếp vào khung chat giữa Tài xế và Hành khách,
        đồng thời đẩy sự kiện WebSocket thời gian thực và chuông thông báo.
        """
        conv = ChatService.ensure_conversation(db, trip.id, trip.driver_id, passenger_id)
        check_prefix = dedupe_prefix or prefix
        if dedupe_prefix:
            existing_msgs = (
                db.query(Message.content)
                .filter(Message.conversation_id == conv.id)
                .all()
            )
            if any((row[0] or "").startswith(check_prefix) for row in existing_msgs):
                return None

        actual_sender_id = sender_id if sender_id is not None else trip.driver_id
        actual_receiver_id = passenger_id if actual_sender_id == trip.driver_id else trip.driver_id

        now = utcnow()
        full_text = f"{prefix} {body}".strip()
        msg = Message(
            conversation_id=conv.id,
            trip_id=trip.id,
            sender_id=actual_sender_id,
            receiver_id=actual_receiver_id,
            content=full_text,
            sent_at=now,
        )
        conv.last_message_at = now
        db.add(msg)
        db.commit()
        db.refresh(msg)

        payload = {
            "type": "chat_message",
            "conversation_id": conv.id,
            "message": {
                "id": msg.id,
                "conversation_id": msg.conversation_id,
                "trip_id": msg.trip_id,
                "sender_id": msg.sender_id,
                "receiver_id": msg.receiver_id,
                "content": msg.content,
                "is_read": msg.is_read,
                "read_at": None,
                "sent_at": iso_utc(msg.sent_at),
            },
        }
        hub.publish_many([trip.driver_id, passenger_id], payload)

        if notify_type and notify_title:
            NotificationService.notify(
                db,
                actual_receiver_id,
                notify_type,
                notify_title,
                body,
                f"/messages?conv={conv.id}",
            )
            if also_notify_driver and actual_receiver_id != trip.driver_id:
                NotificationService.notify(
                    db,
                    trip.driver_id,
                    notify_type,
                    notify_title,
                    body,
                    f"/messages?conv={conv.id}",
                )
        return msg

    @staticmethod
    def check_and_emit_auto_alerts_for_trip(db: Session, trip: Trip) -> int:
        """
        Kiểm tra tự động:
        1. Nếu chuyến xe còn <= 60 phút trước giờ khởi hành (đang OPEN/FULL) -> phát thông báo 'Chuẩn bị khởi hành' vào chat.
        2. Nếu chuyến xe đang chạy (IN_PROGRESS) và đã đi >= 75% quãng đường hoặc còn <= 10 phút -> phát thông báo 'Chuẩn bị kết thúc' vào chat.
        """
        now = utcnow()
        emitted = 0
        active_bookings = [b for b in getattr(trip, "bookings", []) if b.status in ("CONFIRMED", "PENDING")]
        if not active_bookings:
            return 0

        orig_short = trip.origin_name.split(",")[0]
        dest_short = trip.dest_name.split(",")[0]

        # 1. Cảnh báo chuẩn bị khởi hành (trong vòng 60 phút trước giờ xuất phát)
        if trip.status in ("OPEN", "FULL") and trip.departure_time:
            diff_min = (trip.departure_time - now).total_seconds() / 60.0
            if -5.0 <= diff_min <= 60.0:
                remain_str = f"còn khoảng {max(1, int(round(diff_min)))} phút" if diff_min > 1 else "đã tới giờ xuất phát"
                for b in active_bookings:
                    pickup_short = (b.pickup_name or trip.origin_name).split(",")[0]
                    body = (
                        f"Chuyến xe {orig_short} → {dest_short} dự kiến khởi hành lúc {fmt_vn(trip.departure_time)} "
                        f"({remain_str}). Hành khách vui lòng chuẩn bị sẵn sàng tại điểm đón {pickup_short} nhé!"
                    )
                    m = ChatService.emit_journey_alert(
                        db,
                        trip,
                        b.passenger_id,
                        ALERT_PREFIX_DEPARTING,
                        body,
                        dedupe_prefix=ALERT_PREFIX_DEPARTING,
                        notify_type="trip_departing_soon",
                        notify_title=f"Xe chuẩn bị khởi hành ({orig_short} → {dest_short})",
                        also_notify_driver=True,
                    )
                    if m:
                        emitted += 1

        # 2. Cảnh báo chuẩn bị kết thúc hành trình (đạt >= 75% quãng đường hoặc còn <= 10 phút)
        elif trip.status == "IN_PROGRESS":
            prog = trip.progress_pct or 0.0
            rem_sec = trip.remaining_duration_sec
            if prog >= 75.0 or (rem_sec is not None and 0 < rem_sec <= 600):
                rem_min = max(1, int(round((rem_sec or 300) / 60.0)))
                eta_str = f" (dự kiến đến lúc {fmt_vn(trip.eta_at)})" if trip.eta_at else ""
                for b in [bk for bk in active_bookings if bk.status == "CONFIRMED"]:
                    drop_short = (b.dropoff_name or trip.dest_name).split(",")[0]
                    body = (
                        f"Xe đã hoàn thành {round(prog)}% lộ trình và còn khoảng {rem_min} phút nữa sẽ tới "
                        f"điểm trả khách {drop_short}{eta_str}. Hành khách vui lòng kiểm tra lại hành lý và tư trang trước khi xuống xe nhé!"
                    )
                    m = ChatService.emit_journey_alert(
                        db,
                        trip,
                        b.passenger_id,
                        ALERT_PREFIX_ARRIVING,
                        body,
                        dedupe_prefix=ALERT_PREFIX_ARRIVING,
                        notify_type="trip_arriving_soon",
                        notify_title=f"Xe chuẩn bị kết thúc hành trình ({orig_short} → {dest_short})",
                        also_notify_driver=True,
                    )
                    if m:
                        emitted += 1

        return emitted

    @staticmethod
    def _load_conv(db: Session, conv_id: int, viewer: User) -> Conversation:
        conv = (
            db.query(Conversation)
            .options(
                joinedload(Conversation.trip).joinedload(Trip.vehicle),
                joinedload(Conversation.trip).joinedload(Trip.bookings),
                joinedload(Conversation.passenger),
                joinedload(Conversation.driver),
            )
            .filter(Conversation.id == conv_id)
            .first()
        )
        if not conv:
            raise HTTPException(404, "Không tìm thấy hội thoại")
        if viewer.id not in (conv.driver_id, conv.passenger_id):
            raise HTTPException(403, "Bạn không có quyền truy cập hội thoại riêng này")
        return conv

    @staticmethod
    def _sync_booking_conversations(db: Session, viewer: User) -> None:
        """
        Đảm bảo mọi đặt chỗ ĐANG HOẠT ĐỘNG (chuyến OPEN / FULL / IN_PROGRESS, đặt chỗ PENDING / CONFIRMED)
        đều có sẵn phòng chat và thẻ thông tin đặt chỗ ban đầu.
        """
        active_bookings = (
            db.query(Booking)
            .options(joinedload(Booking.trip), joinedload(Booking.passenger))
            .join(Trip, Booking.trip_id == Trip.id)
            .filter(
                (Booking.passenger_id == viewer.id) | (Trip.driver_id == viewer.id),
                Trip.status.in_(("OPEN", "FULL", "IN_PROGRESS")),
                Booking.status.in_(("PENDING", "CONFIRMED")),
            )
            .all()
        )
        for b in active_bookings:
            if not b.trip:
                continue
            conv = ChatService.ensure_conversation(db, b.trip_id, b.trip.driver_id, b.passenger_id)
            msg_cnt = db.query(Message).filter(Message.conversation_id == conv.id).count()
            if msg_cnt == 0:
                pickup_short = (b.pickup_name or b.trip.origin_name).split(",")[0]
                drop_short = (b.dropoff_name or b.trip.dest_name).split(",")[0]
                pax_name = b.passenger.full_name if b.passenger else "Hành khách"
                status_txt = "Đã xác nhận giữ" if b.status == "CONFIRMED" else "Đã gửi yêu cầu đặt"
                ChatService.emit_journey_alert(
                    db,
                    b.trip,
                    b.passenger_id,
                    ALERT_PREFIX_BOOKING,
                    f"{status_txt} {b.seats_booked} ghế cho {pax_name} (Đón tại {pickup_short} → Trả tại {drop_short}, khởi hành lúc {fmt_vn(b.trip.departure_time)}).",
                    dedupe_prefix=ALERT_PREFIX_BOOKING,
                )

    @staticmethod
    def list_conversations(db: Session, viewer: User) -> List[dict]:
        ChatService._sync_booking_conversations(db, viewer)
        settings = SettingsService.all(db)
        convs = (
            db.query(Conversation)
            .options(
                joinedload(Conversation.trip).joinedload(Trip.vehicle),
                joinedload(Conversation.trip).joinedload(Trip.bookings),
                joinedload(Conversation.passenger),
                joinedload(Conversation.driver),
            )
            .filter((Conversation.driver_id == viewer.id) | (Conversation.passenger_id == viewer.id))
            .order_by(Conversation.last_message_at.desc())
            .all()
        )

        # Kiểm tra tự động thông báo sắp khởi hành / sắp kết thúc cho các chuyến đang hoạt động
        checked_trip_ids = set()
        for c in convs:
            if c.trip and c.trip.id not in checked_trip_ids and c.trip.status in ("OPEN", "FULL", "IN_PROGRESS"):
                checked_trip_ids.add(c.trip.id)
                ChatService.check_and_emit_auto_alerts_for_trip(db, c.trip)

        raw_items = []
        seen_completed_keys = set()
        for c in convs:
            if not c.trip:
                continue
            last_msg = (
                db.query(Message)
                .filter(Message.conversation_id == c.id)
                .order_by(Message.sent_at.desc(), Message.id.desc())
                .first()
            )
            is_active_trip = c.trip.status in ("OPEN", "FULL", "IN_PROGRESS")
            recently_opened = bool(c.last_message_at and (utcnow() - c.last_message_at).total_seconds() < 900)

            # Bỏ qua các hội thoại rỗng (0 tin nhắn) của những chuyến cũ đã kết thúc (trừ khi vừa bấm mở hội thoại)
            if not is_active_trip and last_msg is None and not recently_opened:
                continue

            is_driver = viewer.id == c.driver_id
            other = c.passenger if is_driver else c.driver
            if not other:
                continue

            # Với các chuyến cũ đã kết thúc (COMPLETED/CANCELLED/EXPIRED), gộp trùng theo (người chat, tuyến đường) để tránh lặp nhiều dòng test cũ
            if not is_active_trip:
                hist_key = (other.id, c.trip.origin_name, c.trip.dest_name)
                if hist_key in seen_completed_keys:
                    continue
                seen_completed_keys.add(hist_key)

            unread = (
                db.query(Message)
                .filter(Message.conversation_id == c.id, Message.receiver_id == viewer.id, Message.is_read == False)  # noqa: E712
                .count()
            )
            bk = ChatService._get_latest_booking(db, c.trip_id, c.passenger_id)
            can_see_phone = bool(bk and bk.status in ("CONFIRMED", "COMPLETED"))
            veh = c.trip.vehicle if c.trip else None
            veh_str = f"{veh.brand} {veh.model} · {veh.license_plate}" if veh else None

            raw_items.append({
                "id": c.id,
                "trip_id": c.trip_id,
                "trip_status": c.trip.status,
                "origin_name": c.trip.origin_name,
                "dest_name": c.trip.dest_name,
                "departure_time": c.trip.departure_time,
                "other_user": other,
                "other_phone": other.phone if (other and can_see_phone) else None,
                "vehicle_info": veh_str,
                "my_role": "DRIVER" if is_driver else "PASSENGER",
                "booking_status": bk.status if bk else None,
                "seats_booked": bk.seats_booked if bk else None,
                "total_price": bk.total_price if bk else None,
                "pickup_name": (bk.pickup_name if bk and bk.pickup_name else c.trip.origin_name),
                "dropoff_name": (bk.dropoff_name if bk and bk.dropoff_name else c.trip.dest_name),
                "pickup_eta_at": bk.pickup_eta_at if bk else None,
                "eta_at": c.trip.eta_at or c.trip.initial_eta_at,
                "planned_arrival_time": c.trip.planned_arrival_time,
                "progress_pct": c.trip.progress_pct or 0.0,
                "remaining_duration_sec": c.trip.remaining_duration_sec,
                "last_message": last_msg,
                "unread_count": unread,
                "last_message_at": c.last_message_at,
                "is_readonly": ChatService._is_readonly(c.trip, settings),
                "has_booking": bk is not None,
            })

        # Sắp xếp ưu tiên:
        # 1. Chuyến đang chạy (IN_PROGRESS) lên đầu tiên
        # 2. Chuyến sắp khởi hành (OPEN / FULL) sắp xếp theo giờ khởi hành gần nhất lên trước
        # 3. Chuyến đã kết thúc sắp xếp theo tin nhắn mới nhất
        def _sort_key(item: dict):
            st = item["trip_status"]
            dep_ts = item["departure_time"].timestamp() if item["departure_time"] else 0.0
            last_ts = item["last_message_at"].timestamp() if item["last_message_at"] else 0.0
            if st == "IN_PROGRESS":
                return (0, -last_ts)
            if st in ("OPEN", "FULL"):
                return (1, dep_ts)
            return (2, -last_ts)

        raw_items.sort(key=_sort_key)
        return raw_items

    @staticmethod
    def list_messages(db: Session, conv_id: int, viewer: User) -> List[Message]:
        conv = ChatService._load_conv(db, conv_id, viewer)
        if conv.trip and conv.trip.status in ("OPEN", "FULL", "IN_PROGRESS"):
            ChatService.check_and_emit_auto_alerts_for_trip(db, conv.trip)

        # Đánh dấu đã đọc khi người dùng mở hội thoại
        now = utcnow()
        updated = (
            db.query(Message)
            .filter(Message.conversation_id == conv_id, Message.receiver_id == viewer.id, Message.is_read == False)  # noqa: E712
            .update({Message.is_read: True, Message.read_at: now}, synchronize_session=False)
        )
        if updated:
            db.commit()
            other_id = conv.driver_id if viewer.id == conv.passenger_id else conv.passenger_id
            hub.publish(other_id, {"type": "messages_read", "conversation_id": conv_id, "read_at": iso_utc(now)})

        return (
            db.query(Message)
            .filter(Message.conversation_id == conv_id)
            .order_by(Message.sent_at.asc(), Message.id.asc())
            .all()
        )

    @staticmethod
    def send_trip_alert(db: Session, conv_id: int, sender: User, alert_type: str) -> Message:
        """
        Gửi nhanh thẻ thông báo hành trình 2 chiều ngay trong khung chat:
        - Tài xế: Báo chuẩn bị khởi hành (departing_soon), Đã tới điểm đón (at_pickup), Chuẩn bị kết thúc (arriving_soon)
        - Hành khách: Báo đã ra điểm đón (passenger_at_pickup), Xin chờ ít phút (passenger_wait_5m), Sẵn sàng xuống xe (passenger_ready_dropoff)
        """
        conv = ChatService._load_conv(db, conv_id, sender)
        trip = conv.trip
        settings = SettingsService.all(db)
        if ChatService._is_readonly(trip, settings):
            raise HTTPException(400, "Hội thoại đã chuyển sang chế độ chỉ đọc sau khi chuyến kết thúc")
        # ADMIN không tự động là tài xế/hành khách của hội thoại này — quyền quản trị chỉ để override,
        # không được dùng để giả danh một bên và gửi alert trái vai trò.
        is_driver = sender.id == conv.driver_id
        is_passenger = sender.id == conv.passenger_id

        bk = ChatService._get_latest_booking(db, conv.trip_id, conv.passenger_id)
        orig_short = trip.origin_name.split(",")[0]
        dest_short = trip.dest_name.split(",")[0]
        pickup_short = (bk.pickup_name if bk and bk.pickup_name else trip.origin_name).split(",")[0]
        drop_short = (bk.dropoff_name if bk and bk.dropoff_name else trip.dest_name).split(",")[0]

        if alert_type in ("departing_soon", "at_pickup", "arriving_soon"):
            if not is_driver:
                raise HTTPException(403, "Chỉ tài xế của chuyến xe mới được phát thông báo trạng thái xe")
            if alert_type == "departing_soon":
                prefix = ALERT_PREFIX_DEPARTING
                title = f"Xe chuẩn bị khởi hành ({orig_short} → {dest_short})"
                body = (
                    f"Tài xế {sender.full_name} thông báo xe chuẩn bị xuất phát (giờ khởi hành dự kiến {fmt_vn(trip.departure_time)}). "
                    f"Bạn vui lòng chuẩn bị sẵn sàng tại điểm đón {pickup_short} nhé!"
                )
                ntype = "trip_departing_soon"
            elif alert_type == "at_pickup":
                prefix = ALERT_PREFIX_AT_PICKUP
                title = f"Xe đã tới điểm đón ({pickup_short})"
                body = (
                    f"Tài xế {sender.full_name} đã có mặt tại điểm đón {pickup_short}. "
                    f"Bạn vui lòng ra xe để chuyến đi bắt đầu đúng giờ nhé!"
                )
                ntype = "driver_at_pickup"
            else:
                prefix = ALERT_PREFIX_ARRIVING
                eta_time = trip.eta_at or trip.initial_eta_at or trip.planned_arrival_time
                eta_part = f" (dự kiến đến lúc {fmt_vn(eta_time)})" if eta_time else ""
                title = f"Xe chuẩn bị kết thúc hành trình ({drop_short})"
                body = (
                    f"Tài xế {sender.full_name} thông báo xe sắp tới điểm trả khách {drop_short}{eta_part}. "
                    f"Bạn vui lòng kiểm tra lại hành lý và tư trang cá nhân trước khi xuống xe nhé!"
                )
                ntype = "trip_arriving_soon"
        else:
            if not is_passenger:
                raise HTTPException(403, "Chỉ hành khách của chuyến xe mới gửi được phản hồi điểm đón")
            if alert_type == "passenger_at_pickup":
                prefix = ALERT_PREFIX_PAX_PICKUP
                title = f"Hành khách {sender.full_name} đã có mặt tại điểm đón"
                body = f"Hành khách {sender.full_name} thông báo đã đứng chờ sẵn tại điểm đón {pickup_short}."
                ntype = "passenger_at_pickup"
            elif alert_type == "passenger_wait_5m":
                prefix = ALERT_PREFIX_PAX_WAIT
                title = f"Hành khách {sender.full_name} xin chờ ít phút"
                body = f"Hành khách {sender.full_name} đang di chuyển ra điểm đón {pickup_short} và xin bác tài chờ khoảng 3–5 phút."
                ntype = "passenger_wait"
            else:
                prefix = ALERT_PREFIX_PAX_READY_DROP
                title = f"Hành khách {sender.full_name} đã sẵn sàng xuống xe"
                body = f"Hành khách {sender.full_name} đã kiểm tra đầy đủ hành lý và sẵn sàng xuống tại điểm trả khách {drop_short}."
                ntype = "passenger_ready_dropoff"

        msg = ChatService.emit_journey_alert(
            db,
            trip,
            conv.passenger_id,
            prefix,
            body,
            dedupe_prefix=None,
            notify_type=ntype,
            notify_title=title,
            also_notify_driver=False,
            sender_id=sender.id,
        )
        return msg

    @staticmethod
    def send_message(db: Session, conv_id: int, sender: User, content: str) -> Message:
        conv = ChatService._load_conv(db, conv_id, sender)
        settings = SettingsService.all(db)
        if ChatService._is_readonly(conv.trip, settings):
            raise HTTPException(400, "Hội thoại đã chuyển sang chế độ chỉ đọc sau khi chuyến kết thúc")

        text = content.strip()
        if not text:
            raise HTTPException(400, "Nội dung tin nhắn không được để trống")

        # Q-20: Khách chưa có booking chỉ được hỏi tối đa N tin trước khi tài xế trả lời
        if sender.id == conv.passenger_id and not ChatService._has_booking(db, conv.trip_id, conv.passenger_id):
            driver_replied = (
                db.query(Message)
                .filter(Message.conversation_id == conv.id, Message.sender_id == conv.driver_id)
                .count()
                > 0
            )
            if not driver_replied:
                pax_sent = (
                    db.query(Message)
                    .filter(Message.conversation_id == conv.id, Message.sender_id == conv.passenger_id)
                    .count()
                )
                limit = int(settings["inquiry_message_limit"])
                if pax_sent >= limit:
                    raise HTTPException(
                        400,
                        f"Bạn chỉ có thể gửi tối đa {limit} tin nhắn hỏi trước khi đặt chỗ (tới khi tài xế trả lời)",
                    )

        receiver_id = conv.driver_id if sender.id == conv.passenger_id else conv.passenger_id
        now = utcnow()
        msg = Message(
            conversation_id=conv.id,
            trip_id=conv.trip_id,
            sender_id=sender.id,
            receiver_id=receiver_id,
            content=text,
            sent_at=now,
        )
        conv.last_message_at = now
        db.add(msg)
        db.commit()
        db.refresh(msg)

        payload = {
            "type": "chat_message",
            "conversation_id": conv.id,
            "message": {
                "id": msg.id,
                "conversation_id": msg.conversation_id,
                "trip_id": msg.trip_id,
                "sender_id": msg.sender_id,
                "receiver_id": msg.receiver_id,
                "content": msg.content,
                "is_read": msg.is_read,
                "read_at": None,
                "sent_at": iso_utc(msg.sent_at),
            },
        }
        hub.publish_many([sender.id, receiver_id], payload)
        if not hub.is_online(receiver_id):
            NotificationService.notify(
                db, receiver_id, "new_message",
                f"Tin nhắn mới từ {sender.full_name}",
                text[:120], f"/messages?conv={conv.id}",
            )
        return msg


class RideRequestService:
    @staticmethod
    def create(db: Session, user: User, data) -> RideRequest:
        if data.depart_to <= data.depart_from:
            raise HTTPException(400, "Thời gian kết thúc phải sau thời gian bắt đầu")
        from app.services.pricing import SegmentPricingService
        mode = (getattr(data, "booking_mode", None) or "SHARED").upper()
        quote = SegmentPricingService.quote_standalone_request(
            db,
            data.origin_lat,
            data.origin_lng,
            data.dest_lat,
            data.dest_lng,
            data.seats,
            mode,
            data.depart_from,
        )
        rr = RideRequest(
            user_id=user.id,
            origin_name=data.origin_name.strip(),
            origin_lat=data.origin_lat,
            origin_lng=data.origin_lng,
            dest_name=data.dest_name.strip(),
            dest_lat=data.dest_lat,
            dest_lng=data.dest_lng,
            depart_from=data.depart_from,
            depart_to=data.depart_to,
            seats=data.seats,
            booking_mode=mode,
            distance_km=float(quote["distance_km"]),
            estimated_price=float(quote["estimated_price"]),
            note=data.note,
            status="OPEN",
        )
        db.add(rr)
        db.commit()
        db.refresh(rr)
        return db.query(RideRequest).options(joinedload(RideRequest.user)).filter(RideRequest.id == rr.id).first()

    @staticmethod
    def list_open(db: Session) -> List[RideRequest]:
        now = utcnow()
        return (
            db.query(RideRequest)
            .options(joinedload(RideRequest.user))
            .filter(RideRequest.status == "OPEN", RideRequest.depart_to > now)
            .order_by(RideRequest.depart_from.asc())
            .all()
        )

    @staticmethod
    def invite_driver_trip(db: Session, request_id: int, driver: User, trip_id: int) -> None:
        rr = db.query(RideRequest).filter(RideRequest.id == request_id, RideRequest.status == "OPEN").first()
        if not rr:
            raise HTTPException(404, "Không tìm thấy tin tìm xe đang mở")
        trip = db.query(Trip).filter(Trip.id == trip_id, Trip.driver_id == driver.id, Trip.status == "OPEN").first()
        if not trip:
            raise HTTPException(404, "Chuyến xe của bạn không hợp lệ hoặc không còn OPEN")
        NotificationService.notify(
            db, rr.user_id, "ride_invite",
            f"Tài xế {driver.full_name} mời bạn đi chung chuyến #{trip.id}",
            f"{trip.origin_name} → {trip.dest_name} lúc {fmt_vn(trip.departure_time, True)} ({int(trip.price_per_seat):,} đ/ghế)",
            f"/?highlight_trip={trip.id}",
        )

    @staticmethod
    def close(db: Session, request_id: int, user: User) -> None:
        rr = db.query(RideRequest).filter(RideRequest.id == request_id, RideRequest.user_id == user.id).first()
        if not rr:
            raise HTTPException(404, "Không tìm thấy tin tìm xe của bạn")
        rr.status = "CLOSED"
        db.commit()
