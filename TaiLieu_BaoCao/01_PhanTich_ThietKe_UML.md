# BÁO CÁO PHÂN TÍCH VÀ THIẾT KẾ HƯỚNG ĐỐI TƯỢNG VỚI UML
## ĐỀ TÀI: ỨNG DỤNG QUẢN LÝ CHIA SẺ CHUYẾN XE (CAR POOLING - HTTT25)

---

## CHƯƠNG 1: NGHIÊN CỨU SƠ BỘ VÀ XÁC ĐỊNH YÊU CẦU HỆ THỐNG

### 1.1. Phát biểu bài toán
**Hệ thống Quản lý Chia sẻ Chuyến xe (Car Pooling - HTTT25)** hướng tới cộng đồng mở tại **TP. Hồ Chí Minh và các tỉnh lân cận** (Bình Dương, Đồng Nai, Long An, Bà Rịa–Vũng Tàu, Tây Ninh), kết nối người có xe cá nhân còn trống chỗ (**Tài xế**) với người có nhu cầu đi cùng lộ trình (**Hành khách**) để chia sẻ chi phí di chuyển.

Hệ thống tích hợp Frontend (ReactJS + Bản đồ Leaflet + WebSocket) với Backend (Python FastAPI + SQL Server `CarPoolingDB`) qua RESTful API, xác thực JWT, định tuyến đường bộ OSRM (có lớp trừu tượng hóa `RoutingProvider` sẵn sàng chuyển sang Google Routes API), gợi ý địa chỉ Photon/Nominatim và cập nhật thời gian dự kiến đến nơi (**ETA**) theo thời gian thực.

### 1.2. Các chức năng cốt lõi (Đã chuẩn hóa theo nghiệp vụ thực tế)
1. **Xác thực & Quản lý phương tiện**: Đăng ký/Đăng nhập JWT; một tài khoản có thể vừa là Tài xế vừa là Hành khách; quản lý xe (sức chứa trừ 1 chỗ tài xế: `max_shared_seats = seat_capacity - 1`).
2. **Đăng tin chuyến đi**: Chọn điểm đi/đến qua tìm kiếm địa chỉ (Photon) hoặc nhấp bản đồ (Nominatim), xem 2–3 tuyến đường bộ thật (OSRM) kèm chỉ đường từng đoạn, tính giờ dự kiến đến nơi (`planned_arrival_time`) có nhân hệ số giờ cao điểm, sửa chuyến, nhân bản sang các ngày khác, và hủy chuyến kèm lý do.
3. **Tìm kiếm chuyến xe theo lộ trình**: Tìm kiếm không dấu hoặc theo tọa độ trong hành lang bán kính (`ENDPOINT` & `CORRIDOR` dọc tuyến polyline), mặc định lọc chuyến `OPEN` chưa qua giờ và đủ ghế, sắp xếp theo giờ/giá/uy tín/khoảng cách; hỗ trợ đăng **Tin tìm xe (`RideRequest`)** để tài xế mời đi chung.
4. **Quản lý đặt chỗ & Theo dõi ETA thời gian thực**:
   - Đặt chỗ kèm tọa độ điểm đón/trả (kiểm tra lệch tuyến tối đa, chống trùng giờ của hành khách).
   - Duyệt chỗ có khóa dòng SQL Server (`UPDLOCK, ROWLOCK`) chống bán quá ghế; hỗ trợ tự động duyệt; hết hạn tự động nếu quá thời gian phản hồi; từ chối/hủy bắt buộc lý do; xác nhận đã thanh toán; đánh dấu vắng mặt (`NO_SHOW`).
   - Tài xế bấm **Bắt đầu chuyến**: tính lại `initial_eta_at`, ETA đến từng điểm đón và đẩy realtime qua WebSocket cá nhân `/ws`; hỗ trợ cập nhật vị trí GPS và chế độ **Mô phỏng di chuyển** để demo; hoàn thành chuyến (`COMPLETED`) và đánh giá hai chiều (1–5 sao).
5. **Hệ thống tin nhắn nội bộ 1–1 & Thông báo thời gian thực**: Hội thoại riêng theo cặp `(Chuyến đi, Hành khách)`, phân quyền chặt chẽ, giới hạn tin hỏi trước khi đặt chỗ, trạng thái đã đọc/chưa đọc, tự chuyển chỉ đọc sau `N` ngày, kèm chuông thông báo realtime.
6. **Báo cáo thống kê & Quản trị**:
   - *Cá nhân*: Chi phí chia sẻ nhận được (chỉ tính chuyến `COMPLETED`), chi phí tiết kiệm ước tính so với tự lái (đơn giá cấu hình được), tỷ lệ đúng giờ, quãng đường & CO₂ tránh được.
   - *Hệ thống (Chỉ Admin)*: Lọc khoảng ngày, biểu đồ xu hướng theo Ngày/Tuần/Tháng, khung giờ cao điểm, tỷ lệ lấp đầy, tỷ lệ đúng giờ, top tuyến/tài xế, xuất **CSV**, và cấu hình tham số nghiệp vụ.

---

## CHƯƠNG 2: MÔ HÌNH HÓA USE CASE (USE CASE VIEW)

### 2.1. Biểu đồ Use Case Tổng quát

```mermaid
flowchart LR
    subgraph Actors ["Tác nhân (Actors)"]
        U["👤 Người dùng (User)"]
        P["🧳 Hành khách (Passenger)"]
        D["🚗 Tài xế (Driver)"]
        A["🛡️ Quản trị viên (Admin)"]
    end

    P -->|Generalization| U
    D -->|Generalization| U
    A -->|Generalization| U

    subgraph CarPoolingSystem ["Hệ thống Quản lý Chia sẻ Chuyến xe (Car Pooling - HTTT25)"]
        UC01(["UC01: Đăng ký / Đăng nhập JWT"])
        UC02(["UC02: Quản lý hồ sơ & Phương tiện"])
        UC03(["UC03: Đăng tin / Sửa / Nhân bản chuyến đi"])
        UC04(["UC04: Xem tuyến đường bộ & Chỉ đường (OSRM)"])
        UC05(["UC05: Tìm kiếm chuyến xe theo lộ trình/bán kính"])
        UC06(["UC06: Đăng tin tìm xe & Mời đi chung"])
        UC07(["UC07: Đặt chỗ (kèm điểm đón/trả)"])
        UC08(["UC08: Duyệt / Từ chối / Hủy đặt chỗ (có lý do)"])
        UC09(["UC09: Bắt đầu chuyến, cập nhật vị trí & ETA"])
        UC10(["UC10: Hoàn thành chuyến & Đánh giá 2 chiều"])
        UC11(["UC11: Nhắn tin nội bộ 1-1 & Thông báo realtime"])
        UC12(["UC12: Xem thống kê cá nhân"])
        UC13(["UC13: Báo cáo hệ thống, xu hướng & Xuất CSV"])
        UC14(["UC14: Quản trị người dùng & Cấu hình tham số"])
    end

    U --> UC01
    U --> UC02
    U --> UC11
    U --> UC12
    D --> UC03
    D --> UC08
    D --> UC09
    P --> UC05
    P --> UC06
    P --> UC07
    U --> UC10
    A --> UC13
    A --> UC14

    UC03 -.->|"<<uses>>"| UC04
    UC07 -.->|"<<uses>>"| UC01
    UC10 -.->|"<<extends>>"| UC09
```

### 2.2. Đặc tả các Quy tắc Nghiệp vụ & Use Case trọng tâm
- **BR1.1–BR1.7 (Chuyến xe)**: Giờ đi > hiện tại + `min_lead_minutes` (30 phút); điểm đi ≠ điểm đến (≥ 500m); số ghế chia sẻ ≤ `seat_capacity - 1`; không trùng khung giờ giữa các chuyến đang hoạt động của cùng tài xế; chuyển trạng thái tuân thủ máy trạng thái `OPEN ↔ FULL → IN_PROGRESS → COMPLETED` (hoặc `CANCELLED` / `EXPIRED`).
- **BR3.1–BR3.8 (Đặt chỗ)**: Mỗi khách tối đa 1 booking hoạt động/chuyến; không đặt trùng giờ với chuyến khác; kiểm tra điểm đón/trả trong `max_pickup_detour_km`; khóa dòng `trips` khi duyệt (`UPDLOCK, ROWLOCK`); bắt buộc lý do khi từ chối/hủy; tự động hết hạn nếu quá `booking_expiry_hours`.
- **UC09 (Bắt đầu chuyến & ETA)**: Khi tài xế bấm Bắt đầu, hệ thống gọi `RoutingService` tính lại `initial_eta_at`, tính `pickup_eta_at` cho từng khách đã duyệt, đẩy sự kiện `trip_eta_update` qua `ConnectionHub` (`/ws`) và gửi thông báo tới khách. Trong quá trình di chuyển (GPS thật hoặc mô phỏng), `update_position` cập nhật `progress_pct`, `eta_at` và `delay_minutes` theo thời gian thực.

---

## CHƯƠNG 3: MÔ HÌNH LỚP HƯỚNG ĐỐI TƯỢNG (LOGICAL VIEW)

### 3.1. Kiến trúc 3 loại đối tượng của Jacobson (Boundary - Control - Entity)
- **Tầng Thực thể (`<<entity>>` — `app/models/entities.py`)**: `User`, `Vehicle`, `Trip`, `Booking`, `Conversation`, `Message`, `Review`, `Notification`, `RideRequest`, `AppSetting`.
- **Tầng Điều khiển (`<<control>>` — `app/services/`)**: `AuthController`, `VehicleController`, `TripController`, `BookingController`, `ChatService`, `RideRequestService`, `NotificationService`, `ReportController`, `RoutingService` (Strategy: `OsrmProvider`, `GoogleRoutesProvider`, `StraightLineProvider`), `GeocodingService`, `SettingsService`, `ExpiryService`, `ConnectionHub`.
- **Tầng Biên (`<<boundary>>` — `app/routers/api.py` & ReactJS)**: Các RESTful Endpoint, WebSocket `/ws`, và các trang giao diện.

### 3.2. Biểu đồ Lớp Thực thể Chi tiết

```mermaid
classDiagram
    class User {
        <<entity>>
        -int id
        -string full_name
        -string email
        -string phone
        -string role
        -float rating_avg
        -int rating_count
        -float pax_rating_avg
        -int pax_rating_count
        +apply_rating(score, as_driver) float
    }
    class Vehicle {
        <<entity>>
        -int id
        -int driver_id
        -string license_plate
        -int seat_capacity
        +max_shared_seats() int
        +validate_seat_capacity(seats) bool
    }
    class Trip {
        <<entity>>
        -int id
        -int driver_id
        -int vehicle_id
        -datetime departure_time
        -int total_seats
        -int available_seats
        -float price_per_seat
        -string status
        -float distance_km
        -float est_duration_sec
        -string route_polyline
        -datetime started_at
        -datetime initial_eta_at
        -datetime eta_at
        -float progress_pct
        -datetime arrived_at
        +can_book(seats) bool
        +reserve_seats(seats) void
        +release_seats(seats) void
    }
    class Booking {
        <<entity>>
        -int id
        -int trip_id
        -int passenger_id
        -int seats_booked
        -float total_price
        -float pickup_lat
        -float pickup_lng
        -datetime pickup_eta_at
        -string status
        -string cancel_reason
        -bool is_late_cancel
        -bool is_paid
    }
    class Conversation {
        <<entity>>
        -int id
        -int trip_id
        -int passenger_id
        -int driver_id
        -datetime last_message_at
    }
    class Message {
        <<entity>>
        -int id
        -int conversation_id
        -int sender_id
        -int receiver_id
        -string content
        -bool is_read
        -datetime sent_at
    }
    class Review {
        <<entity>>
        -int id
        -int booking_id
        -int reviewer_id
        -int reviewee_id
        -string reviewer_role
        -int rating
    }
    class Notification {
        <<entity>>
        -int id
        -int user_id
        -string type
        -string title
        -bool is_read
    }
    class RideRequest {
        <<entity>>
        -int id
        -int user_id
        -datetime depart_from
        -datetime depart_to
        -int seats
        -string status
    }

    User "1" o-- "0..*" Vehicle
    User "1" --> "0..*" Trip : làm tài xế
    Vehicle "1" --> "0..*" Trip
    Trip "1" *-- "0..*" Booking
    User "1" --> "0..*" Booking : đặt chỗ
    Trip "1" *-- "0..*" Conversation
    Conversation "1" *-- "0..*" Message
    Booking "1" -- "0..2" Review : đánh giá 2 chiều
    User "1" --> "0..*" Notification
    User "1" --> "0..*" RideRequest
```

---

## CHƯƠNG 4: MÔ HÌNH ĐỘNG (BIỂU ĐỒ TRẠNG THÁI, TRÌNH TỰ & HOẠT ĐỘNG)

### 4.1. Biểu đồ Trình tự: Bắt đầu chuyến đi, Cập nhật vị trí & ETA Thời gian thực

```mermaid
sequenceDiagram
    autonumber
    actor D as Tài xế
    actor P as Hành khách
    participant UI as Giao diện & API (Boundary)
    participant TC as TripController (Control)
    participant RS as RoutingService (Strategy)
    participant HUB as ConnectionHub (/ws)
    participant DB as SQL Server (CarPoolingDB)

    D->>UI: Bấm "Bắt đầu chuyến"
    UI->>TC: POST /api/trips/{id}/start
    TC->>RS: get_routes(origin, dest)
    RS-->>TC: RouteResult (distance_m, duration_sec, polyline)
    TC->>DB: UPDATE trips (status=IN_PROGRESS, started_at, initial_eta_at, eta_at) & bookings (pickup_eta_at)
    TC->>HUB: publish(trip_eta_update) + NotificationService.notify(khách)
    HUB-->>P: Đẩy ETA đến nơi & ETA điểm đón qua WebSocket

    loop Mỗi ~1s (Mô phỏng) hoặc GPS thực tế
        D->>UI: Gửi tọa độ hiện tại (lat, lng)
        UI->>TC: POST /api/trips/{id}/position
        TC->>DB: Tính progress_pct, remaining_duration_sec, eta_at -> UPDATE trips
        TC->>HUB: publish(trip_eta_update)
        HUB-->>P: Cập nhật marker xe & giờ dự kiến đến nơi trên bản đồ
    end

    D->>UI: Bấm "Hoàn thành chuyến"
    UI->>TC: POST /api/trips/{id}/complete
    TC->>DB: UPDATE trips (status=COMPLETED, arrived_at) & bookings (COMPLETED)
    TC->>HUB: publish(trip_completed) -> Mở khóa Đánh giá 2 chiều
```

### 4.2. Biểu đồ Trình tự: Tin nhắn nội bộ 1–1

```mermaid
sequenceDiagram
    autonumber
    actor P as Hành khách
    actor D as Tài xế
    participant API as ChatAPI (Boundary)
    participant CS as ChatService (Control)
    participant HUB as ConnectionHub (/ws)
    participant DB as SQL Server

    P->>API: POST /api/conversations {trip_id}
    API->>CS: get_or_create_conversation(trip_id, P)
    CS->>DB: SELECT/INSERT conversations (unique trip_id + passenger_id)
    P->>API: POST /api/conversations/{cid}/messages {content}
    API->>CS: send_message (kiểm tra quyền + giới hạn tin hỏi trước khi đặt)
    CS->>DB: INSERT messages (is_read=False)
    CS->>HUB: publish_many([P, D], chat_message)
    HUB-->>D: Nhận tin nhắn tức thì (đúng hội thoại 1-1)
    D->>API: GET /api/conversations/{cid}/messages
    API->>CS: list_messages -> UPDATE is_read=True -> publish(messages_read)
```
