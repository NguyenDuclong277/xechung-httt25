"""Tầng Biên (<<boundary>>): RESTful API Endpoints & WebSocket cá nhân."""
from datetime import timedelta
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import Response
from sqlalchemy.orm import Session, joinedload

from app.core.config import utcnow
from app.core.database import get_db
from app.core.security import SecurityManager, get_current_admin, get_current_user
from app.models.entities import Review, User, Vehicle
from app.schemas.dto import (
    BookingCreate, BookingOut, BookingQuoteOut, BookingQuoteRequest, BookingReason, BookingUpdate,
    ChangePasswordRequest, CloneResult, ConversationCreate, ConversationOut, DispatchAssignRequestIn,
    DispatchCreateTripIn, DispatchReassignDriverIn, DriverStatusUpdate, InviteIn, MessageCreate,
    MessageOut, MyTripOut, NotificationList, PlaceOut, PositionUpdate, ReviewCreate, ReviewOut,
    RideRequestCreate, RideRequestOut, RideRequestQuoteIn, RouteOptionOut, RoutePreviewOut,
    RoutePreviewRequest, RouteStepOut, TokenResponse, TripAlertCreate, TripClone, TripCreate,
    TripLiveOut, TripOut, TripPage, TripReason, TripUpdate, UserCreate, UserLogin, UserOut,
    UserUpdate, VehicleCreate, VehicleOut, VehicleUpdate,
)
from app.services.accounts import AuthController, VehicleController
from app.services.bookings import BookingController
from app.services.chat_and_requests import ChatService, RideRequestService
from app.services.dispatch import DispatchController
from app.services.geocoding import GeocodingService
from app.services.notifications import NotificationService
from app.services.pricing import SegmentPricingService
from app.services.realtime import hub
from app.services.reports import ReportController
from app.services.routing import RoutingService
from app.services.settings_service import SettingsService
from app.services.trips import TripController

api_router = APIRouter()


# ==================== 1. ĐỊA CHỈ & ĐỊNH TUYẾN (MAPS / OSRM / PHOTON) ====================
@api_router.get("/api/places/search", response_model=List[PlaceOut], tags=["Maps"])
def search_places(q: str = Query(..., min_length=2, max_length=120)):
    return GeocodingService.search(q)


@api_router.get("/api/places/reverse", tags=["Maps"])
def reverse_place(lat: float = Query(..., ge=-90, le=90), lng: float = Query(..., ge=-180, le=180)):
    return {"label": GeocodingService.reverse(lat, lng), "lat": lat, "lng": lng}


@api_router.post("/api/routes/preview", response_model=RoutePreviewOut, tags=["Maps"])
def preview_routes(req: RoutePreviewRequest, db: Session = Depends(get_db)):
    settings = SettingsService.all(db)
    prov, routes = RoutingService.get_routes(
        [(req.origin.lat, req.origin.lng), (req.dest.lat, req.dest.lng)], alternatives=True
    )
    dep = req.departure_time or utcnow()
    factor = 1.0 if prov.has_live_traffic else SettingsService.traffic_factor(settings, dep)
    out_routes: List[RouteOptionOut] = []
    for idx, rt in enumerate(routes):
        est_sec = round(rt.duration_sec * factor, 1)
        out_routes.append(
            RouteOptionOut(
                index=idx,
                summary=rt.summary,
                distance_m=rt.distance_m,
                duration_sec=rt.duration_sec,
                est_duration_sec=est_sec,
                traffic_factor=round(factor, 2),
                polyline=rt.polyline,
                steps=[RouteStepOut(instruction=s.instruction, distance_m=s.distance_m, duration_sec=s.duration_sec, name=s.name) for s in rt.steps],
                eta_at=dep + timedelta(seconds=est_sec),
            )
        )
    return RoutePreviewOut(
        provider=prov.name,
        has_live_traffic=prov.has_live_traffic,
        traffic_note=RoutingService.traffic_note(prov),
        routes=out_routes,
    )


# ==================== 2. XÁC THỰC & HỒ SƠ ====================
@api_router.post("/api/auth/register", response_model=TokenResponse, status_code=201, tags=["Auth"])
def register(user_in: UserCreate, db: Session = Depends(get_db)):
    user = AuthController.register_user(db, user_in)
    return AuthController.authenticate_user(db, user.email, user_in.password)


@api_router.post("/api/auth/login", response_model=TokenResponse, tags=["Auth"])
def login(credentials: UserLogin, db: Session = Depends(get_db)):
    return AuthController.authenticate_user(db, credentials.email, credentials.password)


@api_router.get("/api/auth/me", response_model=UserOut, tags=["Auth"])
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@api_router.put("/api/auth/profile", response_model=UserOut, tags=["Auth"])
def update_profile(data: UserUpdate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return AuthController.update_profile(db, current_user, data)


@api_router.put("/api/auth/change-password", tags=["Auth"])
def change_password(
    data: ChangePasswordRequest, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    AuthController.change_password(db, current_user, data.current_password, data.new_password)
    return {"ok": True}


@api_router.put("/api/auth/driver-status", response_model=UserOut, tags=["Auth"])
def update_driver_status(
    data: DriverStatusUpdate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    current_user.driver_status = data.driver_status
    db.commit()
    db.refresh(current_user)
    return current_user


# ==================== 3. PHƯƠNG TIỆN ====================
@api_router.get("/api/vehicles/my", response_model=List[VehicleOut], tags=["Vehicles"])
def get_my_vehicles(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return VehicleController.my_vehicles(db, current_user)


@api_router.post("/api/vehicles", response_model=VehicleOut, status_code=201, tags=["Vehicles"])
def create_vehicle(vehicle_in: VehicleCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return VehicleController.register_vehicle(db, current_user, vehicle_in)


@api_router.put("/api/vehicles/{vehicle_id}", response_model=VehicleOut, tags=["Vehicles"])
def update_vehicle(
    vehicle_id: int, data: VehicleUpdate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    return VehicleController.update_vehicle(db, current_user, vehicle_id, data)


@api_router.delete("/api/vehicles/{vehicle_id}", status_code=204, tags=["Vehicles"])
def delete_vehicle(vehicle_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    VehicleController.delete_vehicle(db, current_user, vehicle_id)


# ==================== 4. CHUYẾN XE & THEO DÕI ETA ====================
@api_router.get("/api/trips", response_model=TripPage, tags=["Trips"])
def search_trips(
    origin: Optional[str] = Query(None),
    destination: Optional[str] = Query(None),
    origin_lat: Optional[float] = Query(None),
    origin_lng: Optional[float] = Query(None),
    dest_lat: Optional[float] = Query(None),
    dest_lng: Optional[float] = Query(None),
    radius_km: Optional[float] = Query(None, ge=0.5, le=30),
    date: Optional[str] = Query(None),
    time_from: Optional[str] = Query(None),
    time_to: Optional[str] = Query(None),
    min_seats: int = Query(1, ge=1),
    max_price: Optional[float] = Query(None, ge=0),
    sort: str = Query("departure_asc"),
    include_past: bool = Query(False),
    status: Optional[str] = Query(None),
    driver_id: Optional[int] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
):
    return TripController.search_trips(
        db,
        origin_text=origin, dest_text=destination,
        origin_lat=origin_lat, origin_lng=origin_lng,
        dest_lat=dest_lat, dest_lng=dest_lng,
        radius_km=radius_km, date_str=date, time_from=time_from, time_to=time_to,
        min_seats=min_seats, max_price=max_price, sort=sort,
        include_past=include_past, driver_id=driver_id, status_filter=status,
        page=page, page_size=page_size,
    )


@api_router.get("/api/trips/my", response_model=List[MyTripOut], tags=["Trips"])
def get_my_trips(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return TripController.my_trips(db, current_user)


@api_router.get("/api/trips/{trip_id}", response_model=TripOut, tags=["Trips"])
def get_trip_by_id(trip_id: int, db: Session = Depends(get_db)):
    return TripController.get_trip(db, trip_id)


@api_router.post("/api/trips", response_model=TripOut, status_code=201, tags=["Trips"])
def create_trip(trip_in: TripCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return TripController.create_trip(db, current_user, trip_in)


@api_router.put("/api/trips/{trip_id}", response_model=TripOut, tags=["Trips"])
def update_trip(
    trip_id: int, data: TripUpdate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    return TripController.update_trip(db, trip_id, current_user, data)


@api_router.post("/api/trips/{trip_id}/clone", response_model=CloneResult, tags=["Trips"])
def clone_trip(
    trip_id: int, payload: TripClone, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    return TripController.clone_trip(db, trip_id, current_user, payload)


@api_router.post("/api/trips/{trip_id}/start", response_model=TripOut, tags=["Trips"])
def start_trip(trip_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return TripController.start_trip(db, trip_id, current_user)


@api_router.post("/api/trips/{trip_id}/position", tags=["Trips"])
def update_trip_position(
    trip_id: int, pos: PositionUpdate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    return TripController.update_position(db, trip_id, current_user, pos)


@api_router.post("/api/trips/{trip_id}/simulate-step", tags=["Trips"])
def simulate_trip_step(
    trip_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    return TripController.simulate_step(db, trip_id, current_user)


@api_router.get("/api/trips/{trip_id}/live", response_model=TripLiveOut, tags=["Trips"])
def get_trip_live(trip_id: int, db: Session = Depends(get_db)):
    return TripController.get_live(db, trip_id)


@api_router.post("/api/trips/{trip_id}/complete", response_model=TripOut, tags=["Trips"])
def complete_trip(trip_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return TripController.complete_trip(db, trip_id, current_user)


@api_router.post("/api/trips/{trip_id}/cancel", response_model=TripOut, tags=["Trips"])
def cancel_trip(
    trip_id: int, payload: TripReason, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    return TripController.cancel_trip(db, trip_id, current_user, payload.reason)


# ==================== 5. ĐẶT CHỖ & ĐÁNH GIÁ 2 CHIỀU ====================
@api_router.post("/api/bookings/quote", response_model=BookingQuoteOut, tags=["Bookings"])
def quote_booking(payload: BookingQuoteRequest, db: Session = Depends(get_db)):
    return BookingController.quote_booking(db, payload)


@api_router.post("/api/bookings", response_model=BookingOut, status_code=201, tags=["Bookings"])
def create_booking(booking_in: BookingCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return BookingController.request_booking(db, current_user, booking_in)


@api_router.put("/api/bookings/{booking_id}", response_model=BookingOut, tags=["Bookings"])
def update_my_booking(
    booking_id: int, data: BookingUpdate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    return BookingController.update_booking(db, booking_id, current_user, data)


@api_router.get("/api/bookings/my", response_model=List[BookingOut], tags=["Bookings"])
def get_my_bookings(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return BookingController.my_bookings(db, current_user)


@api_router.get("/api/bookings/driver-requests", response_model=List[BookingOut], tags=["Bookings"])
def get_driver_requests(
    trip_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return BookingController.driver_requests(db, current_user, trip_id)


@api_router.post("/api/bookings/{booking_id}/approve", response_model=BookingOut, tags=["Bookings"])
def approve_booking(booking_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return BookingController.approve(db, booking_id, current_user)


@api_router.post("/api/bookings/{booking_id}/reject", response_model=BookingOut, tags=["Bookings"])
def reject_booking(
    booking_id: int, payload: BookingReason, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    return BookingController.reject(db, booking_id, current_user, payload.reason)


@api_router.post("/api/bookings/{booking_id}/cancel", response_model=BookingOut, tags=["Bookings"])
def cancel_booking(
    booking_id: int, payload: BookingReason, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    return BookingController.cancel(db, booking_id, current_user, payload.reason)


@api_router.post("/api/bookings/{booking_id}/no-show", response_model=BookingOut, tags=["Bookings"])
def mark_no_show(booking_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return BookingController.mark_no_show(db, booking_id, current_user)


@api_router.post("/api/bookings/{booking_id}/paid", response_model=BookingOut, tags=["Bookings"])
def mark_paid(booking_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return BookingController.mark_paid(db, booking_id, current_user)


@api_router.post("/api/reviews", response_model=ReviewOut, status_code=201, tags=["Reviews"])
def submit_review(review_in: ReviewCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return BookingController.submit_review(db, current_user, review_in)


@api_router.get("/api/reviews/user/{user_id}", response_model=List[ReviewOut], tags=["Reviews"])
def get_user_reviews(
    user_id: int,
    limit: Optional[int] = Query(None, ge=1, le=100),
    offset: int = Query(0, ge=0),
    role: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    q = (
        db.query(Review)
        .options(joinedload(Review.reviewer))
        .filter(Review.reviewee_id == user_id)
    )
    if role == "DRIVER":
        q = q.filter(Review.reviewer_role == "PASSENGER")
    elif role == "PASSENGER":
        q = q.filter(Review.reviewer_role == "DRIVER")
    q = q.order_by(Review.created_at.desc(), Review.id.desc())
    if offset:
        q = q.offset(offset)
    if limit:
        q = q.limit(limit)
    return q.all()


# ==================== 6. TIN NHẮN NỘI BỘ 1-1 & TIN TÌM XE ====================
@api_router.get("/api/conversations", response_model=List[ConversationOut], tags=["Chat"])
def list_conversations(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return ChatService.list_conversations(db, current_user)


@api_router.post("/api/conversations", response_model=ConversationOut, tags=["Chat"])
def open_conversation(
    payload: ConversationCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    conv = ChatService.get_or_create_conversation(db, payload.trip_id, current_user, payload.passenger_id)
    return ChatService.serialize_conversation(db, conv.id, current_user)


@api_router.get("/api/conversations/{conv_id}/messages", response_model=List[MessageOut], tags=["Chat"])
def list_messages(conv_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return ChatService.list_messages(db, conv_id, current_user)


@api_router.post("/api/conversations/{conv_id}/messages", response_model=MessageOut, status_code=201, tags=["Chat"])
def send_message(
    conv_id: int, payload: MessageCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    return ChatService.send_message(db, conv_id, current_user, payload.content)


@api_router.post("/api/conversations/{conv_id}/trip-alert", response_model=MessageOut, status_code=201, tags=["Chat"])
def send_conversation_trip_alert(
    conv_id: int, payload: TripAlertCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    return ChatService.send_trip_alert(db, conv_id, current_user, payload.alert_type)


@api_router.get("/api/ride-requests", response_model=List[RideRequestOut], tags=["RideRequests"])
def list_ride_requests(db: Session = Depends(get_db)):
    return RideRequestService.list_open(db)


@api_router.post("/api/ride-requests/quote", tags=["RideRequests"])
def quote_ride_request(payload: RideRequestQuoteIn, db: Session = Depends(get_db)):
    return SegmentPricingService.quote_standalone_request(
        db,
        payload.origin_lat,
        payload.origin_lng,
        payload.dest_lat,
        payload.dest_lng,
        payload.seats,
        payload.booking_mode,
        payload.departure_time,
    )


@api_router.post("/api/ride-requests", response_model=RideRequestOut, status_code=201, tags=["RideRequests"])
def create_ride_request(
    payload: RideRequestCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    return RideRequestService.create(db, current_user, payload)


@api_router.post("/api/ride-requests/{request_id}/invite", tags=["RideRequests"])
def invite_to_trip(
    request_id: int, payload: InviteIn, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    RideRequestService.invite_driver_trip(db, request_id, current_user, payload.trip_id)
    return {"ok": True}


@api_router.post("/api/ride-requests/{request_id}/close", tags=["RideRequests"])
def close_ride_request(
    request_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    RideRequestService.close(db, request_id, current_user)
    return {"ok": True}


# ==================== 7. THÔNG BÁO & WEBSOCKET CÁ NHÂN ====================
@api_router.get("/api/notifications", response_model=NotificationList, tags=["Notifications"])
def list_notifications(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    items, unread = NotificationService.list_for(db, current_user.id)
    return {"items": items, "unread_count": unread}


@api_router.post("/api/notifications/read-all", tags=["Notifications"])
def read_all_notifications(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    NotificationService.mark_read(db, current_user.id, None)
    return {"ok": True}


@api_router.post("/api/notifications/{notification_id}/read", tags=["Notifications"])
def read_notification(
    notification_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    NotificationService.mark_read(db, current_user.id, notification_id)
    return {"ok": True}


@api_router.websocket("/ws")
async def user_realtime_ws(websocket: WebSocket, token: Optional[str] = Query(None)):
    from app.core.database import SessionLocal
    payload = SecurityManager.decode_token(token) if token else None
    if not payload or not payload.get("sub"):
        await websocket.close(code=1008)
        return
    user_id = int(payload["sub"])
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        is_active = bool(user and user.is_active)
    finally:
        db.close()
    if not is_active:
        await websocket.close(code=4003)
        return
    await websocket.accept()
    await hub.register(user_id, websocket)
    try:
        while True:
            msg = await websocket.receive_json()
            if msg.get("type") == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        hub.unregister(user_id, websocket)
    except Exception:
        hub.unregister(user_id, websocket)


# ==================== 8. BÁO CÁO THỐNG KÊ & QUẢN TRỊ (ADMIN) ====================
@api_router.get("/api/reports/personal", tags=["Reports"])
def get_personal_report(
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return ReportController.get_personal(db, current_user, date_from, date_to)


@api_router.get("/api/reports/system", tags=["Reports"])
def get_system_report(
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    granularity: str = Query("week", pattern="^(day|week|month|year)$"),
    driver_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    return ReportController.get_system(db, date_from, date_to, granularity, driver_id)


@api_router.get("/api/reports/system/export.csv", tags=["Reports"])
def export_system_csv(
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    csv_text = ReportController.export_system_csv(db, date_from, date_to)
    return Response(
        content=csv_text.encode("utf-8-sig"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="carpooling_report.csv"'},
    )


@api_router.get("/api/reports/admin/drivers/{driver_id}", tags=["Reports"])
def get_admin_driver_detail_report(
    driver_id: int,
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    return ReportController.get_driver_detail(db, driver_id, date_from, date_to)


@api_router.get("/api/reports/admin/drivers/{driver_id}/export.csv", tags=["Reports"])
def export_admin_driver_csv(
    driver_id: int,
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    csv_text = ReportController.export_driver_csv(db, driver_id, date_from, date_to)
    return Response(
        content=csv_text.encode("utf-8-sig"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="driver_{driver_id}_report.csv"'},
    )


# ==================== 9. TRUNG TÂM ĐIỀU PHỐI TÀI XẾ (ADMIN DISPATCH) ====================
@api_router.get("/api/admin/dispatch/overview", tags=["AdminDispatch"])
def admin_dispatch_overview(db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    return DispatchController.get_overview(db)


@api_router.post("/api/admin/dispatch/create-trip", tags=["AdminDispatch"])
def admin_dispatch_create_trip(
    payload: DispatchCreateTripIn, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)
):
    return DispatchController.dispatch_new_trip(db, admin, payload)


@api_router.post("/api/admin/dispatch/assign-request", tags=["AdminDispatch"])
def admin_dispatch_assign_request(
    payload: DispatchAssignRequestIn, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)
):
    return DispatchController.assign_request_to_existing_trip(db, admin, payload)


@api_router.post("/api/admin/dispatch/trips/{trip_id}/reassign", tags=["AdminDispatch"])
def admin_dispatch_reassign_driver(
    trip_id: int,
    payload: DispatchReassignDriverIn,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    return DispatchController.reassign_trip_driver(db, admin, trip_id, payload)


@api_router.get("/api/admin/users", response_model=List[UserOut], tags=["Admin"])
def admin_list_users(db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    return db.query(User).order_by(User.created_at.desc()).all()


@api_router.put("/api/admin/users/{user_id}/toggle-active", response_model=UserOut, tags=["Admin"])
def admin_toggle_user_active(user_id: int, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(404, "Không tìm thấy người dùng")
    if user.id == admin.id:
        raise HTTPException(400, "Không thể tự khóa tài khoản Admin đang đăng nhập")
    user.is_active = not user.is_active
    db.commit()
    db.refresh(user)
    if not user.is_active:
        hub.disconnect_user(user.id, "Tài khoản của bạn đã bị Quản trị viên tạm khóa")
    return user


@api_router.put("/api/admin/vehicles/{vehicle_id}/verify", response_model=VehicleOut, tags=["Admin"])
def admin_verify_vehicle(vehicle_id: int, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    v = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not v:
        raise HTTPException(404, "Không tìm thấy phương tiện")
    v.is_verified = not v.is_verified
    db.commit()
    db.refresh(v)
    return v


@api_router.get("/api/admin/settings", tags=["Admin"])
def admin_get_settings(db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    return SettingsService.describe(db)


@api_router.put("/api/admin/settings", tags=["Admin"])
def admin_update_settings(
    changes: Dict[str, float], db: Session = Depends(get_db), admin: User = Depends(get_current_admin)
):
    try:
        SettingsService.update(db, changes)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return SettingsService.describe(db)


@api_router.post("/api/admin/demo/reset", tags=["Admin"])
def admin_reset_demo_data(admin: User = Depends(get_current_admin)):
    """Làm mới toàn bộ mốc thời gian và dữ liệu mẫu Demo ngay trên giao diện Admin."""
    from app.services.demo_seed import seed_demo_data

    return seed_demo_data()
