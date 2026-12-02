"""Dịch vụ thông báo: lưu DB rồi đẩy tức thì qua WebSocket cá nhân."""
from typing import Optional

from sqlalchemy.orm import Session

from app.core.config import iso_utc
from app.models.entities import Notification
from app.services.realtime import hub


class NotificationService:
    @staticmethod
    def notify(db: Session, user_id: int, ntype: str, title: str, body: str = "", link: Optional[str] = None) -> Notification:
        """Gọi SAU khi giao dịch nghiệp vụ chính đã commit (hàm này tự commit bản ghi thông báo)."""
        n = Notification(user_id=user_id, type=ntype, title=title[:150], body=body[:500], link=link)
        db.add(n)
        db.commit()
        db.refresh(n)
        hub.publish(user_id, {
            "type": "notification",
            "notification": {
                "id": n.id, "type": n.type, "title": n.title, "body": n.body, "link": n.link,
                "is_read": False, "created_at": iso_utc(n.created_at),
            },
        })
        return n

    @staticmethod
    def list_for(db: Session, user_id: int, limit: int = 50):
        items = (
            db.query(Notification).filter(Notification.user_id == user_id)
            .order_by(Notification.created_at.desc(), Notification.id.desc()).limit(limit).all()
        )
        unread = db.query(Notification).filter(Notification.user_id == user_id, Notification.is_read == False).count()  # noqa: E712
        return items, unread

    @staticmethod
    def mark_read(db: Session, user_id: int, notification_id: Optional[int] = None) -> None:
        q = db.query(Notification).filter(Notification.user_id == user_id, Notification.is_read == False)  # noqa: E712
        if notification_id is not None:
            q = q.filter(Notification.id == notification_id)
        q.update({Notification.is_read: True}, synchronize_session=False)
        db.commit()
