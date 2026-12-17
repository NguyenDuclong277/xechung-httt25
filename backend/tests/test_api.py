from datetime import datetime, timedelta, timezone
from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.main import app
from app.models.entities import Booking, Conversation, Message, Notification, Review, RideRequest, Trip

client = TestClient(app)
_BASELINE = {}


def setup_module(module):
    db = SessionLocal()
    try:
        _BASELINE["max_trip_id"] = max([tid for (tid,) in db.query(Trip.id).all()] or [0])
        _BASELINE["max_rr_id"] = max([rid for (rid,) in db.query(RideRequest.id).all()] or [0])
        _BASELINE["max_notif_id"] = max([nid for (nid,) in db.query(Notification.id).all()] or [0])
    finally:
        db.close()


def teardown_module(module):
    """Tự động dọn sạch các chuyến/đơn test sau khi chạy pytest để không làm bẩn dữ liệu Demo."""
    db = SessionLocal()
    try:
        max_tid = _BASELINE.get("max_trip_id", 0)
        max_rid = _BASELINE.get("max_rr_id", 0)
        max_nid = _BASELINE.get("max_notif_id", 0)
        test_tids = [tid for (tid,) in db.query(Trip.id).filter(Trip.id > max_tid).all()]
        if test_tids:
            db.query(RideRequest).filter(RideRequest.assigned_trip_id.in_(test_tids)).update(
                {RideRequest.assigned_trip_id: None}, synchronize_session=False
            )
            cids = [cid for (cid,) in db.query(Conversation.id).filter(Conversation.trip_id.in_(test_tids)).all()]
            if cids:
                db.query(Message).filter(Message.conversation_id.in_(cids)).delete(synchronize_session=False)
                db.query(Conversation).filter(Conversation.id.in_(cids)).delete(synchronize_session=False)
            db.query(Review).filter(Review.trip_id.in_(test_tids)).delete(synchronize_session=False)
            db.query(Booking).filter(Booking.trip_id.in_(test_tids)).delete(synchronize_session=False)
            db.query(Trip).filter(Trip.id.in_(test_tids)).delete(synchronize_session=False)
        db.query(RideRequest).filter(RideRequest.id > max_rid).delete(synchronize_session=False)
        db.query(Notification).filter(Notification.id > max_nid).delete(synchronize_session=False)
        db.commit()
    finally:
        db.close()


def _login(email: str, password: str = "123456"):
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    data = r.json()
    return {"Authorization": f"Bearer {data['access_token']}"}, data["access_token"], data["user"]


def test_01_routing_and_places():
    r = client.post("/api/routes/preview", json={
        "origin": {"lat": 10.8431, "lng": 106.8399},
        "dest": {"lat": 10.7725, "lng": 106.6980},
    })
    assert r.status_code == 200
    body = r.json()
    assert len(body["routes"]) >= 1
    assert body["routes"][0]["distance_m"] > 1000
    assert body["routes"][0]["polyline"]


def test_02_reports_rbac_and_csv():
    user_h, _, huong = _login("huong.pham@carpool.vn")
    admin_h, _, _ = _login("admin@carpool.vn")

    # USER thường không được xem báo cáo toàn hệ thống (403 Forbidden)
    assert client.get("/api/reports/system", headers=user_h).status_code == 403

    # ADMIN xem được Tổng thu nhập toàn ứng dụng, bảng thu nhập tất cả tài xế & 3 bảng Tuần/Tháng/Năm tách riêng
    sys_r = client.get("/api/reports/system", params={"granularity": "week"}, headers=admin_h)
    assert sys_r.status_code == 200
    sys_data = sys_r.json()
    assert len(sys_data["trend"]) >= 4
    assert sys_data["app_income_summary"]["total_app_income"] > 0
    assert len(sys_data["driver_income_table"]) >= 2
    assert len(sys_data["period_tables"]["weekly"]) >= 4
    assert len(sys_data["period_tables"]["monthly"]) >= 1
    assert len(sys_data["period_tables"]["yearly"]) >= 1

    # ADMIN có thể lọc riêng 3 bảng Tuần/Tháng/Năm của 1 tài xế bất kỳ
    sys_driver_r = client.get("/api/reports/system", params={"driver_id": huong["id"], "granularity": "year"}, headers=admin_h)
    assert sys_driver_r.status_code == 200
    assert sys_driver_r.json()["selected_driver_id"] == huong["id"]

    csv_r = client.get("/api/reports/system/export.csv", headers=admin_h)
    assert csv_r.status_code == 200
    assert csv_r.content.startswith(b"\xef\xbb\xbf")  # UTF-8 BOM chuẩn cho Excel Windows
    assert "Mã chuyến" in csv_r.text

    # Cá nhân Tài xế chỉ nhận được dữ liệu của chính mình với 3 bảng Tuần/Tháng/Năm tách riêng
    per_r = client.get("/api/reports/personal", headers=user_h)
    assert per_r.status_code == 200
    per_data = per_r.json()
    assert per_data["user_id"] == huong["id"]
    assert "assumptions" in per_data
    assert "weekly" in per_data["driver_period_tables"]
    assert "monthly" in per_data["driver_period_tables"]
    assert "yearly" in per_data["driver_period_tables"]
    # Tổng thu nhập của cá nhân tài xế phải nhỏ hơn tổng thu nhập toàn ứng dụng của tất cả tài xế
    assert per_data["driver_stats"]["shared_cost_received"] < sys_data["app_income_summary"]["total_app_income"]


def test_03_trip_validation_and_search():
    tuan_h, _, _ = _login("tuan.tran@carpool.vn")
    vehs = client.get("/api/vehicles/my", headers=tuan_h).json()
    vf8_id = vehs[0]["id"]  # seat_capacity = 5 => max_shared_seats = 4

    # 1. Quá khứ -> lỗi 400
    past = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    r_past = client.post("/api/trips", headers=tuan_h, json={
        "vehicle_id": vf8_id,
        "origin_name": "Chợ Bến Thành, Q.1", "origin_lat": 10.7725, "origin_lng": 106.6980,
        "dest_name": "Landmark 81, Bình Thạnh", "dest_lat": 10.7950, "dest_lng": 106.7218,
        "departure_time": past, "total_seats": 3, "price_per_seat": 30000,
    })
    assert r_past.status_code == 400

    # 2. Đặt 5 ghế trên xe 5 chỗ (chưa trừ tài xế) -> lỗi 400
    future = (datetime.now(timezone.utc) + timedelta(days=6, hours=2)).isoformat()
    r_seats = client.post("/api/trips", headers=tuan_h, json={
        "vehicle_id": vf8_id,
        "origin_name": "Chợ Bến Thành, Q.1", "origin_lat": 10.7725, "origin_lng": 106.6980,
        "dest_name": "Landmark 81, Bình Thạnh", "dest_lat": 10.7950, "dest_lng": 106.7218,
        "departure_time": future, "total_seats": 5, "price_per_seat": 30000,
    })
    assert r_seats.status_code == 400

    # 3. Tạo 1 chuyến mở trong tương lai để kiểm chứng tìm kiếm không dấu & theo tọa độ bán kính bất kể ngày chạy test
    valid_dep_dt = datetime.now(timezone.utc) + timedelta(days=9, hours=4)
    for ex in client.get("/api/trips/my", headers=tuan_h).json():
        if ex["status"] in ("OPEN", "FULL"):
            ex_dt = datetime.fromisoformat(ex["departure_time"].replace("Z", "+00:00"))
            if abs((ex_dt - valid_dep_dt).total_seconds()) < 6 * 3600:
                client.post(f"/api/trips/{ex['id']}/cancel", headers=tuan_h, json={"reason": "Dọn chuyến test search"})
    seed_tr = client.post("/api/trips", headers=tuan_h, json={
        "vehicle_id": vf8_id,
        "origin_name": "Vinhomes Grand Park, TP. Thủ Đức, TP.HCM", "origin_lat": 10.8431, "origin_lng": 106.8399,
        "dest_name": "Chợ Bến Thành, Quận 1, TP.HCM", "dest_lat": 10.7725, "dest_lng": 106.6980,
        "departure_time": valid_dep_dt.isoformat(), "total_seats": 3, "price_per_seat": 45000,
    })
    assert seed_tr.status_code == 201, seed_tr.text
    seed_tid = seed_tr.json()["id"]

    try:
        sr_text = client.get("/api/trips", params={"destination": "ben thanh"})
        assert sr_text.status_code == 200
        assert sr_text.json()["total"] >= 1

        sr_geo = client.get("/api/trips", params={
            "origin_lat": 10.8431, "origin_lng": 106.8399,
            "dest_lat": 10.7725, "dest_lng": 106.6980, "radius_km": 4,
        })
        assert sr_geo.status_code == 200
        assert sr_geo.json()["total"] >= 1
    finally:
        client.post(f"/api/trips/{seed_tid}/cancel", headers=tuan_h, json={"reason": "Hoàn tất test search"})


def test_04_end_to_end_trip_eta_booking_chat_review():
    huong_h, _, huong = _login("huong.pham@carpool.vn")
    linh_h, linh_tok, linh = _login("linh.vo@carpool.vn")
    huy_h, _, huy = _login("huy.do@carpool.vn")

    veh_id = client.get("/api/vehicles/my", headers=huong_h).json()[0]["id"]
    now_utc = datetime.now(timezone.utc)
    # Dọn các chuyến OPEN sắp chạy trong 4h tới của tài xế test để test_04 luôn idempotent
    for existing in client.get("/api/trips/my", headers=huong_h).json():
        if existing["status"] in ("OPEN", "FULL"):
            dep_dt = datetime.fromisoformat(existing["departure_time"].replace("Z", "+00:00"))
            if abs((dep_dt - now_utc).total_seconds()) < 4 * 3600:
                client.post(f"/api/trips/{existing['id']}/cancel", headers=huong_h, json={"reason": "Dọn chuyến test"})

    dep = (now_utc + timedelta(minutes=45)).isoformat()

    # Đăng chuyến trong cửa sổ cho phép Bắt đầu (start_window_minutes = 180)
    cr = client.post("/api/trips", headers=huong_h, json={
        "vehicle_id": veh_id,
        "origin_name": "Chợ Bến Thành, Quận 1, TP.HCM", "origin_lat": 10.7725, "origin_lng": 106.6980,
        "dest_name": "Sân bay Tân Sơn Nhất, Tân Bình, TP.HCM", "dest_lat": 10.8185, "dest_lng": 106.6588,
        "departure_time": dep, "total_seats": 3, "price_per_seat": 35000,
    })
    assert cr.status_code == 201, cr.text
    trip = cr.json()
    tid = trip["id"]
    assert trip["est_duration_sec"] > 0
    assert trip["planned_arrival_time"] is not None

    # Linh đặt chỗ kèm tọa độ điểm đón
    bk = client.post("/api/bookings", headers=linh_h, json={
        "trip_id": tid, "seats_booked": 1,
        "pickup_name": "Chợ Bến Thành", "pickup_lat": 10.7725, "pickup_lng": 106.6980,
        "dropoff_name": "Sân bay Tân Sơn Nhất", "dropoff_lat": 10.8185, "dropoff_lng": 106.6588,
        "pickup_note": "Cổng Nam",
    })
    assert bk.status_code == 201, bk.text
    bid = bk.json()["id"]

    # Duyệt đặt chỗ
    ap = client.post(f"/api/bookings/{bid}/approve", headers=huong_h)
    assert ap.status_code == 200
    assert ap.json()["status"] == "CONFIRMED"

    # Mở hội thoại 1-1 & kiểm tra phân quyền người ngoài (Huy bị 403)
    cv = client.post("/api/conversations", headers=linh_h, json={"trip_id": tid})
    assert cv.status_code == 200
    cid = cv.json()["id"]
    assert client.get(f"/api/conversations/{cid}/messages", headers=huy_h).status_code == 403

    # Gửi tin nhắn & nhận qua WebSocket cá nhân
    with client.websocket_connect(f"/ws?token={linh_tok}") as ws:
        ws.send_json({"type": "ping"})
        assert ws.receive_json()["type"] == "pong"

        sm = client.post(f"/api/conversations/{cid}/messages", headers=huong_h, json={"content": "Chị sắp xuất phát nhé!"})
        assert sm.status_code == 201

    # Bấm Bắt đầu chuyến -> có initial_eta_at & eta_at
    st = client.post(f"/api/trips/{tid}/start", headers=huong_h)
    assert st.status_code == 200, st.text
    assert st.json()["status"] == "IN_PROGRESS"
    assert st.json()["initial_eta_at"] is not None

    # Cập nhật vị trí mô phỏng gần điểm đến (>= 75% lộ trình) -> Tự động phát thông báo "CHUẨN BỊ KẾT THÚC" vào khung chat
    pos = client.post(f"/api/trips/{tid}/position", headers=huong_h, json={"lat": 10.8165, "lng": 106.6600, "source": "sim"})
    assert pos.status_code == 200
    assert pos.json()["progress_pct"] >= 75

    # Tài xế bấm nút phát thông báo nhanh trong chat (Ví dụ: Đã tới điểm đón)
    alert_res = client.post(f"/api/conversations/{cid}/trip-alert", headers=huong_h, json={"alert_type": "at_pickup"})
    assert alert_res.status_code == 201
    assert "ĐÃ TỚI ĐIỂM ĐÓN" in alert_res.json()["content"]

    # Không thể đánh giá trước khi hoàn thành
    rv_early = client.post("/api/reviews", headers=linh_h, json={"booking_id": bid, "rating": 5, "comment": "Sớm"})
    assert rv_early.status_code == 400

    # Hoàn thành chuyến -> Đánh giá 2 chiều & Xác nhận đã thanh toán
    cp = client.post(f"/api/trips/{tid}/complete", headers=huong_h)
    assert cp.status_code == 200
    assert cp.json()["status"] == "COMPLETED"

    # Kiểm tra trong lịch sử chat có đầy đủ các thẻ thông báo hành trình tự động: Chuẩn bị khởi hành, Đã khởi hành, Chuẩn bị kết thúc, Đã đến nơi
    chat_msgs = client.get(f"/api/conversations/{cid}/messages", headers=linh_h).json()
    all_contents = "\n".join(m["content"] for m in chat_msgs)
    assert "CHUẨN BỊ KHỞI HÀNH" in all_contents
    assert "XE ĐÃ KHỞI HÀNH" in all_contents
    assert "CHUẨN BỊ KẾT THÚC" in all_contents
    assert "ĐÃ ĐẾN NƠI" in all_contents

    assert client.post(f"/api/bookings/{bid}/paid", headers=huong_h).status_code == 200
    assert client.post("/api/reviews", headers=linh_h, json={"booking_id": bid, "rating": 5, "comment": "Rất tốt"}).status_code == 201
    assert client.post("/api/reviews", headers=huong_h, json={"booking_id": bid, "rating": 5, "comment": "Khách đúng giờ"}).status_code == 201


def test_06_simulate_step_endpoint():
    """Nút 'Di chuyển tiếp' trong chat phải gọi được endpoint simulate-step."""
    huong_h, _, _ = _login("huong.pham@carpool.vn")
    veh_id = client.get("/api/vehicles/my", headers=huong_h).json()[0]["id"]
    now_utc = datetime.now(timezone.utc)
    dep = (now_utc + timedelta(minutes=50)).isoformat()
    cr = client.post("/api/trips", headers=huong_h, json={
        "vehicle_id": veh_id,
        "origin_name": "Chợ Bến Thành, Quận 1, TP.HCM", "origin_lat": 10.7725, "origin_lng": 106.6980,
        "dest_name": "Sân bay Tân Sơn Nhất, Tân Bình, TP.HCM", "dest_lat": 10.8185, "dest_lng": 106.6588,
        "departure_time": dep, "total_seats": 3, "price_per_seat": 35000,
    })
    assert cr.status_code == 201, cr.text
    tid = cr.json()["id"]
    assert client.post(f"/api/trips/{tid}/start", headers=huong_h).status_code == 200

    before = client.get(f"/api/trips/{tid}").json()["progress_pct"]
    step = client.post(f"/api/trips/{tid}/simulate-step", headers=huong_h)
    assert step.status_code == 200, step.text
    assert step.json()["progress_pct"] > before

    assert client.post(f"/api/trips/{tid}/complete", headers=huong_h).status_code == 200


def test_05_edge_cases_hardening():
    admin_h, _, _ = _login("admin@carpool.vn")
    minh_h, _, _ = _login("minh.nguyen@carpool.vn")
    linh_h, _, linh = _login("linh.vo@carpool.vn")
    huy_h, _, huy = _login("huy.do@carpool.vn")

    # 1. Reverse geocoding landmark cache (0 request ra Nominatim)
    rev = client.get("/api/places/reverse", params={"lat": 10.7725, "lng": 106.6980})
    assert rev.status_code == 200
    assert "Chợ Bến Thành" in rev.json()["label"]

    # 2. Tạo chuyến auto_accept = True chỉ có 1 ghế cuối cùng
    veh_id = client.get("/api/vehicles/my", headers=minh_h).json()[0]["id"]
    target_dt = datetime.now(timezone.utc) + timedelta(days=12, hours=3)
    for existing in client.get("/api/trips/my", headers=minh_h).json():
        if existing["status"] in ("OPEN", "FULL"):
            dep_dt = datetime.fromisoformat(existing["departure_time"].replace("Z", "+00:00"))
            if abs((dep_dt - target_dt).total_seconds()) < 12 * 3600:
                client.post(f"/api/trips/{existing['id']}/cancel", headers=minh_h, json={"reason": "Dọn chuyến test"})
    dep = target_dt.isoformat()
    cr = client.post("/api/trips", headers=minh_h, json={
        "vehicle_id": veh_id,
        "origin_name": "Chợ Bến Thành, Quận 1, TP.HCM", "origin_lat": 10.7725, "origin_lng": 106.6980,
        "dest_name": "Landmark 81, Bình Thạnh, TP.HCM", "dest_lat": 10.7950, "dest_lng": 106.7218,
        "departure_time": dep, "total_seats": 1, "price_per_seat": 30000, "auto_accept": True,
    })
    assert cr.status_code == 201, cr.text
    tid = cr.json()["id"]

    # Khách 1 (Linh) đặt 1 ghế cuối -> tự động CONFIRMED, chuyến chuyển FULL
    b1 = client.post("/api/bookings", headers=linh_h, json={"trip_id": tid, "seats_booked": 1})
    assert b1.status_code == 201
    b1_id = b1.json()["id"]
    assert b1.json()["status"] == "CONFIRMED"
    assert client.get(f"/api/trips/{tid}").json()["status"] == "FULL"
    assert client.get(f"/api/trips/{tid}").json()["available_seats"] == 0

    # Kiểm tra OOP: Tài xế xem GET /api/trips/my thấy danh sách hành khách (bookings) nhúng trực tiếp trong Trip
    minh_trips = client.get("/api/trips/my", headers=minh_h).json()
    my_trip_obj = next(t for t in minh_trips if t["id"] == tid)
    assert len(my_trip_obj["bookings"]) == 1
    assert my_trip_obj["bookings"][0]["id"] == b1_id
    assert my_trip_obj["bookings"][0]["passenger"]["id"] == linh["id"]

    # Kiểm tra OOP: Hành khách cập nhật thông tin chỗ đã đặt (PUT /api/bookings/{id})
    upd_b = client.put(f"/api/bookings/{b1_id}", headers=linh_h, json={
        "pickup_name": "Cổng Bắc Chợ Bến Thành",
        "dropoff_name": "Sảnh Vinhomes Landmark 81",
        "pickup_note": "Tôi có 1 balo nhỏ",
        "seats_booked": 1,
    })
    assert upd_b.status_code == 200, upd_b.text
    assert upd_b.json()["pickup_name"] == "Cổng Bắc Chợ Bến Thành"
    assert upd_b.json()["pickup_note"] == "Tôi có 1 balo nhỏ"
    assert "co_passengers" in upd_b.json()

    # Khách 2 (Huy) đặt tiếp 1 ghế trên chuyến auto_accept đã hết chỗ -> bị chặn 400 (không âm ghế)
    b2 = client.post("/api/bookings", headers=huy_h, json={"trip_id": tid, "seats_booked": 1})
    assert b2.status_code == 400

    # 3. Tài xế hủy chuyến đã có khách CONFIRMED -> Cascade hủy booking + thông báo
    can = client.post(f"/api/trips/{tid}/cancel", headers=minh_h, json={"reason": "Xe bảo dưỡng đột xuất"})
    assert can.status_code == 200
    assert can.json()["status"] == "CANCELLED"

    linh_bookings = client.get("/api/bookings/my", headers=linh_h).json()
    cancelled_b1 = next(b for b in linh_bookings if b["id"] == b1.json()["id"])
    assert cancelled_b1["status"] == "CANCELLED"
    assert "Tài xế hủy chuyến" in (cancelled_b1["cancel_reason"] or "")

    notifs = client.get("/api/notifications", headers=linh_h).json()["items"]
    assert any(n["type"] == "trip_cancelled" and str(tid) in n["title"] for n in notifs)

    # 4. Admin khóa tài khoản -> JWT 7 ngày bị vô hiệu hóa ngay lập tức
    lock_res = client.put(f"/api/admin/users/{huy['id']}/toggle-active", headers=admin_h)
    assert lock_res.status_code == 200
    assert lock_res.json()["is_active"] is False

    try:
        assert client.get("/api/auth/me", headers=huy_h).status_code == 401
    finally:
        # Mở khóa lại để giữ nguyên trạng thái dữ liệu mẫu
        unlock_res = client.put(f"/api/admin/users/{huy['id']}/toggle-active", headers=admin_h)
        assert unlock_res.json()["is_active"] is True
    assert client.get("/api/auth/me", headers=huy_h).status_code == 200


def test_07_segment_pricing_and_corridor_occupancy():
    """Kiểm chứng: Giá A->C khác giá B->C theo số km thực tế & Khách A->B xuống ở B giải phóng chỗ cho khách B->C."""
    huong_h, _, _ = _login("huong.pham@carpool.vn")
    linh_h, _, _ = _login("linh.vo@carpool.vn")
    huy_h, _, _ = _login("huy.do@carpool.vn")

    veh_id = client.get("/api/vehicles/my", headers=huong_h).json()[0]["id"]
    target_dt = datetime.now(timezone.utc) + timedelta(days=15, hours=2)
    for ex in client.get("/api/trips/my", headers=huong_h).json():
        if ex["status"] in ("OPEN", "FULL"):
            ex_dt = datetime.fromisoformat(ex["departure_time"].replace("Z", "+00:00"))
            if abs((ex_dt - target_dt).total_seconds()) < 8 * 3600:
                client.post(f"/api/trips/{ex['id']}/cancel", headers=huong_h, json={"reason": "Dọn chuyến test chặng"})

    # Tuyến A (Chợ Bến Thành) -> C (KĐT ĐHQG Thủ Đức) đi ngang qua B (Landmark 81), chỉ mở 1 ghế khách duy nhất
    cr = client.post("/api/trips", headers=huong_h, json={
        "vehicle_id": veh_id,
        "origin_name": "Chợ Bến Thành, Quận 1, TP.HCM", "origin_lat": 10.7725, "origin_lng": 106.6980,
        "dest_name": "Khu đô thị ĐHQG TP.HCM, TP. Thủ Đức", "dest_lat": 10.8700, "dest_lng": 106.8030,
        "departure_time": target_dt.isoformat(),
        "total_seats": 1,
        "price_per_seat": 120000,
        "auto_accept": True,
    })
    assert cr.status_code == 201, cr.text
    tid = cr.json()["id"]

    try:
        # 1. Báo giá trọn tuyến A -> C vs chặng giữa B -> C
        q_full = client.post("/api/bookings/quote", json={
            "trip_id": tid, "seats_booked": 1, "booking_mode": "SHARED",
            "pickup_lat": 10.7725, "pickup_lng": 106.6980,
            "dropoff_lat": 10.8700, "dropoff_lng": 106.8030,
        }).json()
        q_bc = client.post("/api/bookings/quote", json={
            "trip_id": tid, "seats_booked": 1, "booking_mode": "SHARED",
            "pickup_lat": 10.7950, "pickup_lng": 106.7218,
            "dropoff_lat": 10.8700, "dropoff_lng": 106.8030,
        }).json()
        assert q_full["total_price"] == 120000
        assert q_bc["segment_km"] < q_full["segment_km"]
        assert q_bc["total_price"] < q_full["total_price"]
        assert q_bc["saved_vs_full_route"] > 0

        # 2. Khách 1 (Linh) đặt chặng đầu A -> B (Chợ Bến Thành -> Landmark 81)
        b_ab = client.post("/api/bookings", headers=linh_h, json={
            "trip_id": tid, "seats_booked": 1, "booking_mode": "SHARED",
            "pickup_name": "Chợ Bến Thành", "pickup_lat": 10.7725, "pickup_lng": 106.6980,
            "dropoff_name": "Landmark 81", "dropoff_lat": 10.7950, "dropoff_lng": 106.7218,
        })
        assert b_ab.status_code == 201, b_ab.text
        assert b_ab.json()["total_price"] < 120000
        # Dù xe chỉ có 1 ghế, nhưng Linh xuống tại B nên đoạn B -> C vẫn còn trống -> chuyến vẫn OPEN!
        assert client.get(f"/api/trips/{tid}").json()["status"] == "OPEN"

        # 3. Khách 2 (Huy) thử đặt trùng chặng A -> B -> bị chặn vì đoạn A -> B đã kín 1/1 ghế
        b_dup_ab = client.post("/api/bookings", headers=huy_h, json={
            "trip_id": tid, "seats_booked": 1, "booking_mode": "SHARED",
            "pickup_name": "Chợ Bến Thành", "pickup_lat": 10.7725, "pickup_lng": 106.6980,
            "dropoff_name": "Landmark 81", "dropoff_lat": 10.7950, "dropoff_lng": 106.7218,
        })
        assert b_dup_ab.status_code == 400

        # 4. Khách 2 (Huy) đặt chặng nối tiếp B -> C (Landmark 81 -> ĐHQG) -> THÀNH CÔNG!
        b_bc = client.post("/api/bookings", headers=huy_h, json={
            "trip_id": tid, "seats_booked": 1, "booking_mode": "SHARED",
            "pickup_name": "Landmark 81", "pickup_lat": 10.7950, "pickup_lng": 106.7218,
            "dropoff_name": "KĐT ĐHQG", "dropoff_lat": 10.8700, "dropoff_lng": 106.8030,
        })
        assert b_bc.status_code == 201, b_bc.text
        assert b_bc.json()["total_price"] < 120000
        # Nay cả A->B lẫn B->C đều đã kín -> chuyến tự động chuyển sang FULL!
        assert client.get(f"/api/trips/{tid}").json()["status"] == "FULL"
    finally:
        client.post(f"/api/trips/{tid}/cancel", headers=huong_h, json={"reason": "Dọn chuyến sau test_07"})


def test_08_admin_driver_dispatch_and_reassign():
    """Kiểm chứng: Khách gửi đơn đặt chuyến -> Admin điều phối giao Tài xế A -> Admin đổi sang Tài xế B."""
    admin_h, _, _ = _login("admin@carpool.vn")
    linh_h, _, _ = _login("linh.vo@carpool.vn")
    tuan_h, _, tuan = _login("tuan.tran@carpool.vn")
    minh_h, _, minh = _login("minh.nguyen@carpool.vn")

    tuan_veh = client.get("/api/vehicles/my", headers=tuan_h).json()[0]["id"]
    minh_veh = client.get("/api/vehicles/my", headers=minh_h).json()[0]["id"]

    dep_from = datetime.now(timezone.utc) + timedelta(days=18, hours=3)
    dep_to = dep_from + timedelta(hours=2)

    # Dọn chuyến trùng khung giờ nếu có của Tuấn và Minh
    for hdr in (tuan_h, minh_h):
        for ex in client.get("/api/trips/my", headers=hdr).json():
            if ex["status"] in ("OPEN", "FULL"):
                ex_dt = datetime.fromisoformat(ex["departure_time"].replace("Z", "+00:00"))
                if abs((ex_dt - dep_from).total_seconds()) < 8 * 3600:
                    client.post(f"/api/trips/{ex['id']}/cancel", headers=hdr, json={"reason": "Dọn test điều phối"})

    # 1. Khách tạo đơn đặt chuyến theo lộ trình riêng -> tự tính km & báo giá
    rr_res = client.post("/api/ride-requests", headers=linh_h, json={
        "origin_name": "Chợ Bến Thành, Quận 1", "origin_lat": 10.7725, "origin_lng": 106.6980,
        "dest_name": "Sân bay Tân Sơn Nhất", "dest_lat": 10.8185, "dest_lng": 106.6588,
        "depart_from": dep_from.isoformat(),
        "depart_to": dep_to.isoformat(),
        "seats": 2,
        "booking_mode": "SHARED",
        "note": "Cần cốp để 1 vali",
    })
    assert rr_res.status_code == 201, rr_res.text
    rr = rr_res.json()
    assert rr["distance_km"] > 1.0
    assert rr["estimated_price"] > 0

    # 2. Admin xem tổng quan điều phối
    ov = client.get("/api/admin/dispatch/overview", headers=admin_h)
    assert ov.status_code == 200
    assert any(r["id"] == rr["id"] for r in ov.json()["pending_requests"])

    # 3. Admin gom đơn và chỉ định Tài xế Tuấn chạy
    disp = client.post("/api/admin/dispatch/create-trip", headers=admin_h, json={
        "request_ids": [rr["id"]],
        "driver_id": tuan["id"],
        "vehicle_id": tuan_veh,
        "departure_time": dep_from.isoformat(),
        "notes": "Lệnh điều phối test_08",
    })
    assert disp.status_code == 200, disp.text
    tid = disp.json()["trip_id"]

    try:
        tr_info = client.get(f"/api/trips/{tid}").json()
        assert tr_info["is_dispatched"] is True
        assert tr_info["driver_id"] == tuan["id"]

        # 4. Tài xế Tuấn báo sự cố -> Admin đổi sang Tài xế Minh
        reas = client.post(f"/api/admin/dispatch/trips/{tid}/reassign", headers=admin_h, json={
            "driver_id": minh["id"],
            "vehicle_id": minh_veh,
            "reason": "Xe Tuấn cần kiểm tra lốp, đổi sang xe Minh",
        })
        assert reas.status_code == 200, reas.text
        assert client.get(f"/api/trips/{tid}").json()["driver_id"] == minh["id"]
    finally:
        client.post(f"/api/trips/{tid}/cancel", headers=admin_h, json={"reason": "Dọn chuyến sau test_08"})


def test_09_admin_driver_detail_report_and_csv():
    """Kiểm chứng: Admin xem hồ sơ thống kê chi tiết từng tài xế & xuất CSV riêng tài xế đó."""
    admin_h, _, _ = _login("admin@carpool.vn")
    user_h, _, huong = _login("huong.pham@carpool.vn")

    # Người dùng thường không được gọi API thống kê chi tiết tài xế của Admin
    assert client.get(f"/api/reports/admin/drivers/{huong['id']}", headers=user_h).status_code == 403

    # Admin xem được trọn vẹn hồ sơ, xe, KPI, danh sách chuyến + chặng khách & đánh giá của tài xế
    det = client.get(f"/api/reports/admin/drivers/{huong['id']}", headers=admin_h)
    assert det.status_code == 200, det.text
    body = det.json()
    assert body["driver"]["id"] == huong["id"]
    assert len(body["driver"]["vehicles"]) >= 1
    assert "cancel_rate" in body["kpis"]
    assert "dispatched_trips" in body["kpis"]
    assert isinstance(body["trips"], list)
    assert isinstance(body["reviews"], list)

    csv_res = client.get(f"/api/reports/admin/drivers/{huong['id']}/export.csv", headers=admin_h)
    assert csv_res.status_code == 200
    assert csv_res.content.startswith(b"\xef\xbb\xbf")
    assert "Chặng khách đi" in csv_res.text

