"""Điều khiển tài khoản & phương tiện."""
from typing import Any, Dict, List

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import SecurityManager
from app.models.entities import ACTIVE_TRIP_STATUSES, Trip, User, Vehicle
from app.schemas.dto import UserCreate, UserUpdate, VehicleCreate, VehicleUpdate


class AuthController:
    @staticmethod
    def register_user(db: Session, user_in: UserCreate) -> User:
        if db.query(User).filter(User.email == user_in.email.lower()).first():
            raise HTTPException(400, "Email này đã được đăng ký trong hệ thống")
        user = User(
            full_name=user_in.full_name.strip(), email=user_in.email.lower(), phone=user_in.phone.strip(),
            password_hash=SecurityManager.hash_password(user_in.password),
            department=(user_in.department or "Thành viên cộng đồng").strip(), role="USER",
            rating_avg=0.0, rating_count=0, pax_rating_avg=0.0, pax_rating_count=0,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return user

    @staticmethod
    def authenticate_user(db: Session, email: str, password: str) -> Dict[str, Any]:
        user = db.query(User).filter(User.email == email.lower()).first()
        if not user or not SecurityManager.verify_password(password, user.password_hash):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Email hoặc mật khẩu không chính xác")
        if not user.is_active:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Tài khoản của bạn đã bị khóa bởi Quản trị viên")
        token = SecurityManager.create_access_token({"sub": str(user.id), "email": user.email, "role": user.role})
        return {"access_token": token, "token_type": "bearer", "user": user}

    @staticmethod
    def update_profile(db: Session, user: User, data: UserUpdate) -> User:
        for field, value in data.model_dump(exclude_unset=True).items():
            if value is not None:
                setattr(user, field, value.strip() if isinstance(value, str) else value)
        db.commit()
        db.refresh(user)
        return user

    @staticmethod
    def change_password(db: Session, user: User, current_password: str, new_password: str) -> None:
        if not SecurityManager.verify_password(current_password, user.password_hash):
            raise HTTPException(400, "Mật khẩu hiện tại chưa chính xác")
        if len(new_password) < 6:
            raise HTTPException(400, "Mật khẩu mới cần có ít nhất 6 ký tự")
        # Phải khớp register/authenticate (đều dùng mật khẩu nguyên vẹn), nếu không người dùng
        # không đăng nhập được bằng chính mật khẩu vừa đặt khi có khoảng trắng đầu/cuối.
        user.password_hash = SecurityManager.hash_password(new_password)
        db.commit()


class VehicleController:
    @staticmethod
    def register_vehicle(db: Session, driver: User, v: VehicleCreate) -> Vehicle:
        plate = v.license_plate.upper().strip()
        if db.query(Vehicle).filter(Vehicle.license_plate == plate).first():
            raise HTTPException(400, "Biển số xe này đã được đăng ký trong hệ thống")
        vehicle = Vehicle(
            driver_id=driver.id, license_plate=plate, brand=v.brand.strip(), model=v.model.strip(),
            color=v.color.strip(), seat_capacity=v.seat_capacity, year=v.year, is_verified=False,
        )
        db.add(vehicle)
        db.commit()
        db.refresh(vehicle)
        return vehicle

    @staticmethod
    def my_vehicles(db: Session, driver: User) -> List[Vehicle]:
        return db.query(Vehicle).filter(Vehicle.driver_id == driver.id).order_by(Vehicle.id).all()

    @staticmethod
    def _own(db: Session, driver: User, vehicle_id: int) -> Vehicle:
        v = db.query(Vehicle).filter(Vehicle.id == vehicle_id, Vehicle.driver_id == driver.id).first()
        if not v:
            raise HTTPException(404, "Không tìm thấy phương tiện của bạn")
        return v

    @staticmethod
    def update_vehicle(db: Session, driver: User, vehicle_id: int, data: VehicleUpdate) -> Vehicle:
        v = VehicleController._own(db, driver, vehicle_id)
        changes = data.model_dump(exclude_unset=True)
        if "seat_capacity" in changes and changes["seat_capacity"] is not None:
            max_seats = db.query(Trip).filter(
                Trip.vehicle_id == v.id, Trip.status.in_(ACTIVE_TRIP_STATUSES)
            ).with_entities(Trip.total_seats).all()
            if any(s[0] > changes["seat_capacity"] - 1 for s in max_seats):
                raise HTTPException(400, "Sức chứa mới nhỏ hơn số ghế của chuyến đang mở trên xe này")
        for k, val in changes.items():
            if val is not None:
                setattr(v, k, val.strip() if isinstance(val, str) else val)
        db.commit()
        db.refresh(v)
        return v

    @staticmethod
    def delete_vehicle(db: Session, driver: User, vehicle_id: int) -> None:
        v = VehicleController._own(db, driver, vehicle_id)
        if db.query(Trip).filter(Trip.vehicle_id == v.id).count() > 0:
            raise HTTPException(400, "Xe đã gắn với chuyến đi nên không thể xóa")
        db.delete(v)
        db.commit()
