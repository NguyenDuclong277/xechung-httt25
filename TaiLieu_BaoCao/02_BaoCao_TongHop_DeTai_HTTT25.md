# BÁO CÁO ĐỒ ÁN MÔN HỌC
## ĐỀ TÀI 25: ỨNG DỤNG QUẢN LÝ CHIA SẺ CHUYẾN XE (CAR POOLING - HTTT25)

---

### THÔNG TIN CHUNG ĐỀ TÀI
- **Tên đề tài**: Ứng dụng Quản lý Chia sẻ Chuyến xe — **XeChung** (Car Pooling)
- **Mã đề tài**: `HTTT25`
- **Ngôn ngữ lập trình chính**: **Python 3.12** (Backend RESTful API, Xác thực JWT, WebSocket thời gian thực, ORM hướng đối tượng)
- **Giao diện người dùng (Frontend)**: **ReactJS 18** (Vite 6, Tailwind CSS v3, Framer Motion, React-Leaflet)
- **Hệ quản trị Cơ sở dữ liệu**: **Microsoft SQL Server** (`CarPoolingDB`)
- **Môi trường triển khai**: **Docker Compose + Nginx Reverse Proxy** (và hỗ trợ chạy cục bộ trên Windows)
- **Nhóm thực hiện**: *(Điền thông tin 2 sinh viên thực hiện)*
  - Sinh viên 1: `[Họ và tên] — [MSSV]` *(Phụ trách Backend Python, CSDL SQL Server, RESTful API, Bảo mật JWT & WebSocket)*
  - Sinh viên 2: `[Họ và tên] — [MSSV]` *(Phụ trách Phân tích thiết kế UML, Giao diện ReactJS, Bản đồ Leaflet, Kiểm thử & Triển khai Docker)*

---

## PHẦN 1: MÔ TẢ MỤC TIÊU CỦA ĐỀ TÀI

### 1.1. Bối cảnh và lý do chọn đề tài
Tại các đô thị lớn như TP. Hồ Chí Minh và các tỉnh lân cận (Bình Dương, Đồng Nai, Long An, Bà Rịa – Vũng Tàu, Tây Ninh), nhu cầu di chuyển hằng ngày của nhân viên văn phòng, sinh viên và người dân đi làm, đi công tác là rất lớn. Phần lớn xe ô tô cá nhân chỉ có 1–2 người ngồi, để trống 3–6 ghế gây lãng phí chi phí nhiên liệu, gia tăng ùn tắc giao thông và lượng khí thải $\text{CO}_2$.

**Ứng dụng Quản lý Chia sẻ Chuyến xe (XeChung – Car Pooling)** ra đời nhằm kết nối những người sở hữu xe cá nhân còn ghế trống (**Tài xế**) với những khách hàng hoặc đồng nghiệp cùng cơ quan có chung lộ trình (**Hành khách**), giúp tối ưu hóa ghế trống, chia sẻ chi phí xăng xe minh bạch và di chuyển an toàn.

### 1.2. Mục tiêu tổng quát và mục tiêu cụ thể
- **Mục tiêu cốt lõi**: Xây dựng hoàn chỉnh một ứng dụng Web tích hợp giữa giao diện **Frontend (ReactJS)** và máy chủ **Backend (Python FastAPI)** thông qua hệ thống **RESTful API** và **WebSocket** để xử lý dữ liệu thời gian thực.
- **Mục tiêu nghiệp vụ**:
  1. Cho phép tài xế đăng tin chuyến đi kèm điểm đi/đến trên bản đồ thực tế, thời gian khởi hành, số ghế chia sẻ (tối đa 32 ghế, đã trừ chỗ tài xế) và chi phí chia sẻ/ghế.
  2. Cho phép hành khách tìm kiếm chuyến xe theo từ khóa không dấu hoặc theo hành lang lộ trình thực tế (bán kính quanh tuyến đường bộ OSRM), đặt chỗ và theo dõi giờ dự kiến đến nơi (**ETA**).
  3. Quản lý toàn diện vòng đời đặt chỗ (chờ duyệt, giữ chỗ, đổi điểm đón/số ghế, hủy kèm lý do, khóa chống bán quá ghế, đánh giá hai chiều).
  4. Xây dựng hệ thống tin nhắn nội bộ 1–1 theo từng chuyến đi kết hợp thông báo hành trình tự động và gửi nhanh 1 chạm theo thời gian thực.
  5. Cung cấp hệ thống báo cáo thống kê trực quan bằng biểu đồ cột (theo Tuần/Tháng/Năm, theo từng tài xế, toàn ứng dụng) và xuất dữ liệu CSV cho quản trị viên.

### 1.3. Mức độ đáp ứng 4 yêu cầu kỹ thuật bắt buộc của môn học

| STT | Yêu cầu cơ bản của đề tài | Giải pháp thực hiện trong dự án XeChung | Trạng thái |
| :-: | :--- | :--- | :-: |
| 1 | Thiết lập môi trường & vẽ đầy đủ 4 sơ đồ UML (Use Case, Class, Sequence, Activity) | Thiết lập môi trường Python 3.12 + Node 20 + SQL Server + Docker; vẽ đầy đủ 4 sơ đồ PlantUML tại [Sodo_UML/](file:///f:/PT_UngDung/TaiLieu_BaoCao/Sodo_UML) và đặc tả chi tiết tại [01_PhanTich_ThietKe_UML.md](file:///f:/PT_UngDung/TaiLieu_BaoCao/01_PhanTich_ThietKe_UML.md). | **Hoàn thành 100%** |
| 2 | Hoàn thiện RESTful API và Xác thực (JWT) | Xây dựng >35 endpoint RESTful API chuẩn HTTP (`GET/POST/PUT/DELETE`), xác thực **JWT Bearer Token** kết hợp băm mật khẩu **Bcrypt** và phân quyền 3 cấp (`GUEST`, `USER`, `ADMIN`). | **Hoàn thành 100%** |
| 3 | Kết nối Frontend (ReactJS) với Backend qua API | Frontend ReactJS 18 kết nối Backend qua **Axios Interceptor** (tự đính kèm JWT) và **WebSocket `/ws`** cho dữ liệu thời gian thực; triển khai đồng bộ qua **Nginx Reverse Proxy**. | **Hoàn thành 100%** |
| 4 | Ngôn ngữ lập trình chính: Python | Toàn bộ tầng nghiệp vụ hướng đối tượng, ORM SQLAlchemy, định tuyến OSRM, báo cáo thống kê và kiểm thử tự động `pytest` được viết bằng **Python 3.12**. | **Hoàn thành 100%** |

---

## PHẦN 2: YÊU CẦU ĐẶC TẢ NGƯỜI DÙNG (USER REQUIREMENTS)

### 2.1. Phân cấp tác nhân (3 cấp phân quyền bảo mật)

| Cấp độ | Tác nhân | Phạm vi quyền hạn & Ràng buộc bảo mật |
| :-: | :--- | :--- |
| **Cấp 1** | **Khách vãng lai (`GUEST`)** | Chỉ được xem trang Tìm kiếm chuyến xe (`/`), xem lộ trình bản đồ và truy cập trang Đăng nhập / Đăng ký (`/login`). Khi thực hiện thao tác nghiệp vụ (đặt chỗ, nhắn tin, đăng tin tìm xe, vào trang cá nhân) hệ thống tự động yêu cầu đăng nhập. |
| **Cấp 2** | **Thành viên (`USER`)** | Một tài khoản duy nhất có thể linh hoạt chuyển đổi 2 vai trò trên giao diện:<br>- **Hành khách**: Tìm chuyến, đặt chỗ, chỉnh sửa điểm đón/trả & số ghế, hủy chỗ, nhắn tin tài xế, theo dõi tiến độ xe trên bản đồ, đánh giá tài xế.<br>- **Tài xế**: Quản lý phương tiện, đăng/sửa/nhân bản/hủy chuyến, duyệt/từ chối khách, bắt đầu chuyến & mô phỏng/cập nhật GPS, hoàn thành chuyến, xác nhận thu tiền, xem thống kê thu nhập cá nhân.<br>*Tuyệt đối không được truy cập trang Quản trị `/admin` (bị ẩn menu và chặn cả ở Frontend lẫn Backend `403 Forbidden`).* |
| **Cấp 3** | **Quản trị viên (`ADMIN`)** | Quyền quản trị tối cao: Xem báo cáo doanh thu toàn hệ thống & theo từng tài xế, xuất báo cáo CSV, khóa/mở khóa tài khoản vi phạm (ngắt kết nối WebSocket tức thì), xác minh phương tiện và cấu hình 18 tham số vận hành hệ thống (`app_settings`). |

### 2.2. Yêu cầu chức năng (Functional Requirements)
- **FR-01 (Xác thực & Hồ sơ cá nhân)**: Đăng ký, đăng nhập JWT, đổi mật khẩu có kiểm tra mật khẩu cũ, cập nhật thông tin cá nhân, chuyển đổi vai trò Hành khách ↔ Tài xế và chế độ Sáng/Tối, xem lịch sử đánh giá nhận được có phân trang.
- **FR-02 (Quản lý phương tiện & Đăng tin chuyến đi)**: Thêm/sửa/xóa xe (kiểm tra sức chứa $2 \dots 33$ chỗ, số ghế chia sẻ tối đa = `seat_capacity - 1` và $\le 32$). Chọn điểm đi/đến bằng tìm kiếm địa chỉ hoặc nhấp trực tiếp trên bản đồ; xem nhiều phương án tuyến đường bộ OSRM kèm khoảng cách, thời gian dự kiến có tính hệ số giờ cao điểm; chặn đăng chuyến trùng khung giờ của cùng tài xế.
- **FR-03 (Tìm kiếm chuyến xe & Tin tìm xe)**: Lọc chuyến theo điểm đi/đến không dấu hoặc theo tọa độ bán kính ($1, 3, 5, 10$ km) khớp cả điểm đầu/cuối (`ENDPOINT`) lẫn đón dọc đường (`CORRIDOR`), lọc theo ngày, số ghế trống, sắp xếp theo giờ/giá/đánh giá/khoảng cách. Hỗ trợ hành khách đăng **Tin tìm xe (`RideRequest`)** để tài xế mời đi chung.
- **FR-04 (Quản lý đặt chỗ & Vòng đời chuyến đi)**:
  - Hành khách đặt chỗ (chọn nhanh số ghế, điểm đón/trả có kiểm tra độ lệch tối đa khỏi lộ trình), sửa điểm đón/trả/số ghế trước khi xe chạy, hủy chỗ kèm lý do.
  - Tài xế xem sơ đồ ghế trực quan (`TripSeatMap`), duyệt/từ chối khách (sử dụng khóa dòng SQL Server `WITH (UPDLOCK, ROWLOCK)` chống bán vượt ghế), hỗ trợ chế độ tự động nhận khách (`auto_accept`), đánh dấu đã thu tiền hoặc vắng mặt (`NO_SHOW`).
  - Vận hành chuyến theo máy trạng thái: `OPEN ↔ FULL → IN_PROGRESS → COMPLETED` (hoặc `CANCELLED` / `EXPIRED`). Khi bắt đầu chuyến, cập nhật vị trí GPS / mô phỏng di chuyển và đẩy ETA theo thời gian thực qua WebSocket.
- **FR-05 (Tin nhắn nội bộ 1–1 & Thông báo thời gian thực)**: Hội thoại riêng theo từng cặp `(Chuyến đi, Hành khách)`, giới hạn số tin hỏi trước khi đặt chỗ, trạng thái đã đọc/chưa đọc, thanh tiến trình 4 chặng hành trình, gửi nhanh thẻ thông báo hành trình 1 chạm và tự động phát thẻ khi xe khởi hành / đạt $\ge 75\%$ quãng đường / hoàn thành.
- **FR-06 (Báo cáo thống kê)**: Biểu đồ cột trực quan thống kê thu nhập theo Tuần / Tháng / Năm cho Tài xế và toàn hệ thống + từng tài xế cho Quản trị viên; hỗ trợ xuất file CSV chuẩn UTF-8 BOM mở trực tiếp trên Excel.
- **FR-07 (Quản trị hệ thống)**: Quản lý danh sách tài khoản, khóa/mở khóa người dùng thời gian thực, chỉnh sửa nóng 18 tham số nghiệp vụ lưu trong bảng `app_settings`.

### 2.3. Yêu cầu phi chức năng (Non-Functional Requirements)
- **Bảo mật**: Mật khẩu băm bằng Bcrypt; xác thực JWT có kiểm tra trạng thái `is_active` theo thời gian thực (tài khoản bị khóa mất hiệu lực ngay lập tức); cô lập cổng Backend (`8000`) và SQL Server (`1433`) trong mạng nội bộ Docker, chỉ mở 1 cổng giao diện duy nhất (`5173`) qua Nginx Reverse Proxy.
- **Thời gian thực & Độ trễ**: Phản hồi API trung bình `< 250 ms`; WebSocket duy trì heartbeat 25 giây và tự kết nối lại sau 3 giây khi mất mạng; worker chạy nền mỗi 60 giây tự động quét chuyến/đặt chỗ quá hạn.
- **Trải nghiệm người dùng (UX) & Tương thích đa thiết bị**: Giao diện Responsive thích ứng mượt mà trên cả Máy tính và Điện thoại (có thanh điều hướng dưới đáy Mobile Bottom Tab Bar); hiệu ứng chuyển động lò xo chuẩn iOS (`Framer Motion` chỉ dùng thuộc tính GPU `transform`/`opacity`).

---

## PHẦN 3: PHÂN TÍCH ĐỀ TÀI & THIẾT KẾ LAYOUT

### 3.1. Phân tích kiến trúc Hướng Đối Tượng (OOAD)
Hệ thống Backend Python được tổ chức nghiêm ngặt theo mô hình **3 lớp đối tượng chuẩn của Jacobson (Boundary – Control – Entity)** nhằm đảm bảo tính đóng gói, tách biệt trách nhiệm và dễ bảo trì:

1. **Tầng Biên (`<<boundary>>`)** — `backend/app/routers/api.py`, `backend/app/schemas/dto.py`: Tiếp nhận yêu cầu HTTP RESTful và kết nối WebSocket, kiểm tra hợp lệ dữ liệu đầu vào/đầu ra bằng Pydantic v2 (chặn tọa độ sai miền, số ghế vượt chuẩn, chuẩn hóa múi giờ UTC ISO-8601).
2. **Tầng Điều khiển (`<<control>>`)** — `backend/app/services/`: Tách thành các lớp điều khiển chuyên biệt theo từng miền nghiệp vụ:
   - `AuthController`, `VehicleController` (`accounts.py`)
   - `TripController` (`trips.py`)
   - `BookingController` (`bookings.py`)
   - `ChatService`, `RideRequestService` (`chat_and_requests.py`)
   - `ReportController` (`reports.py`)
   - `RoutingService` áp dụng **Strategy Pattern** (`OsrmProvider`, `GoogleRoutesProvider`, `StraightLineProvider`)
   - `ConnectionHub` (`realtime.py`), `ExpiryService` (`expiry.py`), `NotificationService` (`notifications.py`), `SettingsService` (`settings_service.py`)
3. **Tầng Thực thể (`<<entity>>`)** — `backend/app/models/entities.py`: Ánh xạ hướng đối tượng (ORM SQLAlchemy 2.0) sang 10 bảng trong SQL Server kèm các phương thức nghiệp vụ đóng gói trực tiếp trên thực thể (`User.apply_rating()`, `Vehicle.validate_seat_capacity()`, `Trip.can_book()`, `Trip.reserve_seats()`, `Trip.release_seats()`).

### 3.2. Thiết kế Cơ sở dữ liệu Quan hệ (SQL Server — `CarPoolingDB`)
Hệ thống gồm **10 bảng**: 9 bảng thực thể nghiệp vụ liên kết chặt chẽ bằng khóa ngoại (`Foreign Key`) và 1 bảng cấu hình tham số toàn cục độc lập:

| STT | Tên bảng | Mô tả vai trò & Liên kết chính |
| :-: | :--- | :--- |
| 1 | `users` | Tài khoản người dùng, vai trò (`USER`/`ADMIN`), điểm uy tín tài xế & hành khách, trạng thái `is_active`. |
| 2 | `vehicles` | Phương tiện của tài xế (`driver_id → users.id`), biển số duy nhất, sức chứa `seat_capacity`. |
| 3 | `trips` | Chuyến xe (`driver_id → users.id`, `vehicle_id → vehicles.id`), lộ trình polyline, trạng thái, vị trí GPS & ETA. |
| 4 | `bookings` | Phiếu đặt chỗ (`trip_id → trips.id`, `passenger_id → users.id`), điểm đón/trả, số ghế, thanh toán, lý do hủy. |
| 5 | `conversations` | Hội thoại 1–1 duy nhất theo cặp `(trip_id, passenger_id)` kèm `driver_id`. |
| 6 | `messages` | Tin nhắn chi tiết (`conversation_id → conversations.id`), trạng thái `is_read`, hỗ trợ thẻ thông báo hành trình. |
| 7 | `reviews` | Đánh giá hai chiều (`booking_id`, `reviewer_id`, `reviewee_id`, ràng buộc duy nhất mỗi bên 1 lần/đặt chỗ). |
| 8 | `notifications` | Thông báo cá nhân (`user_id → users.id`) đồng bộ thời gian thực qua WebSocket. |
| 9 | `ride_requests` | Tin đăng tìm xe của hành khách (`user_id → users.id`). |
| 10 | `app_settings` | **Bảng cấu hình tham số toàn cục (`key`–`value`)**: Lưu 18 quy tắc vận hành chung (hệ số kẹt xe, bán kính mặc định, thời gian bắt đầu sớm, hạn hủy sát giờ...). Được thiết kế đứng độc lập (không gắn khóa ngoại vào người dùng/chuyến cụ thể) kết hợp Cache TTL 20 giây trong `SettingsService` để Admin thay đổi quy tắc toàn hệ thống theo thời gian thực mà không cần sửa code. |

### 3.3. Hệ thống 4 Sơ đồ UML đã thiết kế
Toàn bộ 4 sơ đồ chuẩn UML đều được đặc tả chi tiết trong [01_PhanTich_ThietKe_UML.md](file:///f:/PT_UngDung/TaiLieu_BaoCao/01_PhanTich_ThietKe_UML.md) và mã nguồn PlantUML tương ứng trong thư mục [Sodo_UML/](file:///f:/PT_UngDung/TaiLieu_BaoCao/Sodo_UML):
1. **Sơ đồ Use Case**: [01_use_case_diagram.puml](file:///f:/PT_UngDung/TaiLieu_BaoCao/Sodo_UML/01_use_case_diagram.puml)
2. **Sơ đồ Lớp (Class Diagram)**: [02_class_diagram.puml](file:///f:/PT_UngDung/TaiLieu_BaoCao/Sodo_UML/02_class_diagram.puml)
3. **Sơ đồ Tuần tự (Sequence Diagrams)**: [03_sequence_diagrams.puml](file:///f:/PT_UngDung/TaiLieu_BaoCao/Sodo_UML/03_sequence_diagrams.puml)
4. **Sơ đồ Hoạt động (Activity Diagrams)**: [04_activity_diagrams.puml](file:///f:/PT_UngDung/TaiLieu_BaoCao/Sodo_UML/04_activity_diagrams.puml)

> **Hướng dẫn xuất hình ảnh sơ đồ chèn vào file Word**: Mở từng file `.puml` trên trang web [plantuml.com/plantuml](https://www.plantuml.com/plantuml) (hoặc cài extension **PlantUML** trong VS Code rồi bấm `Alt + D`) để xem hình ảnh sắc nét và tải về định dạng `PNG/SVG` chèn trực tiếp vào báo cáo.

### 3.4. Thiết kế Layout Giao diện (UI/UX)
- **Hệ thống nhận diện thị giác theo vai trò**:
  - Chế độ **Hành khách**: Tông màu chủ đạo **Xanh dương (`#2563EB`)**.
  - Chế độ **Tài xế**: Tông màu chủ đạo **Vàng cam (`#F59E0B`)**.
  - Hỗ trợ chế độ **Sáng / Tối (Light / Dark Mode)** lưu trên trình duyệt.
- **Bố cục chuẩn hóa trên 7 trang màn hình**:
  1. **Thanh điều hướng (`Navbar`)**: Trên Desktop là thanh ngang cố định trên cùng (`Tìm chuyến`, `Đăng chuyến`, `Chuyến của tôi`, `Tin nhắn`, `Thống kê`, `Quản trị` chỉ hiện với Admin, chuông thông báo realtime, hồ sơ); trên Mobile tự động chuyển sang **Bottom Tab Bar** tiện thao tác bằng một tay.
  2. **Trang Đăng nhập / Đăng ký (`/login`)**: Layout 2 cột cân đối chiều cao cố định (Cột trái giới thiệu giá trị sản phẩm; Cột phải có thanh chuyển đổi mượt mà `Đăng nhập | Đăng ký`).
  3. **Trang Khám phá & Tìm chuyến (`/`)**: Thanh tìm kiếm 1 hàng có đảo chiều + định vị GPS + chip lọc bán kính/ghế/sắp xếp; bố cục 2 cột **Danh sách thẻ chuyến xe (60%) + Bản đồ lộ trình React-Leaflet cố định bên phải (40%)** (trên Mobile có nút chuyển `Danh sách | Bản đồ`).
  4. **Trang Đăng chuyến (`/post-trip`)**: Quy trình 3 bước trực quan (Chọn/Thêm xe → Điểm đi/đến & chạm bản đồ → Thời gian, ghế, giá gợi ý) kèm bản đồ xem trước 2–3 tuyến đường bộ OSRM.
  5. **Trang Quản lý Chuyến & Đặt chỗ (`/bookings`)**: Chia rõ 2 không gian `Chỗ tôi đặt` và `Chuyến tôi đăng` với hiệu ứng trượt tab `layoutId`, sơ đồ ghế `TripSeatMap` lồng trong từng đối tượng chuyến, bản đồ theo dõi tiến độ trực tiếp và các hộp thoại thao tác dạng **iOS Bottom Sheet** trượt từ dưới lên (hỗ trợ thanh kéo Grabber vuốt đóng).
  6. **Trang Tin nhắn (`/messages`)**: Bố cục 2 cột cố định chiều cao màn hình (Danh sách hội thoại bên trái + Khung chat thời gian thực kèm thanh tiến trình 4 chặng & nút gửi thông báo hành trình 1 chạm bên phải).
  7. **Trang Báo cáo Thống kê (`/reports`) & Quản trị (`/admin`) & Hồ sơ (`/profile`)**: Trình bày số liệu KPI kết hợp biểu đồ cột hợp nhất dễ đọc, bảng quản trị tài khoản và bảng tinh chỉnh tham số hệ thống.

---

## PHẦN 4: MÔ TẢ CÁC CHỨC NĂNG THỰC HIỆN

### 4.1. Đăng ký, Đăng nhập & Phân quyền 3 cấp
- **Backend**: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `PUT /api/auth/profile`, `PUT /api/auth/change-password`.
- **Cơ chế hoạt động**: Khi đăng nhập thành công, máy chủ cấp chuỗi **JWT** ký bằng thuật toán `HS256`. Mọi request gửi lên đều đi qua `get_current_user` kiểm tra chữ ký và trạng thái `is_active` trong SQL Server. Ở Frontend, hai chốt chặn `<RequireAuthRoute>` và `<RequireAdminRoute>` trong [App.jsx](file:///f:/PT_UngDung/frontend/src/App.jsx) bảo vệ tuyệt đối các đường dẫn riêng tư và ẩn hoàn toàn `/admin` khỏi người dùng thường lẫn khách vãng lai.

### 4.2. Đăng tin chuyến đi & Định tuyến đường bộ OSRM
- **Backend**: `POST /api/routes/preview`, `GET /api/places/search`, `GET /api/places/reverse`, `POST /api/trips`, `PUT /api/trips/{id}`, `POST /api/trips/{id}/clone`, `POST /api/trips/{id}/cancel`.
- **Cơ chế hoạt động**: Tài xế chọn phương tiện, nhập địa chỉ hoặc chọn điểm trên bản đồ. Backend gọi `RoutingService` truy vấn tuyến đường bộ thật OSRM, tính khoảng cách thực tế, thời gian di chuyển nhân hệ số giờ cao điểm (`traffic_factor_peak` / `traffic_factor_offpeak`), kiểm tra trùng khung giờ (`_check_driver_overlap`) rồi lưu polyline vào SQL Server. Tài xế có thể nhân bản 1 chuyến sang nhiều ngày kế tiếp bằng 1 thao tác.

### 4.3. Tìm kiếm chuyến xe theo lộ trình & Đăng tin tìm xe
- **Backend**: `GET /api/trips`, `GET/POST /api/ride-requests`, `POST /api/ride-requests/{id}/invite`.
- **Cơ chế hoạt động**: `TripController.search_trips()` tự động quét chuyến quá hạn trước khi trả kết quả, hỗ trợ tìm văn bản không dấu (`normalize_text`) và thuật toán hình học `polyline_match` kiểm tra điểm đón/trả của khách nằm trong bán kính cho phép dọc theo lộ trình polyline (điểm trả phải nằm sau điểm đón theo chiều di chuyển của xe).

### 4.4. Quản lý đặt chỗ, Sơ đồ ghế & Theo dõi ETA thời gian thực
- **Backend**: `POST /api/bookings`, `PUT /api/bookings/{id}`, `POST /api/bookings/{id}/approve|reject|cancel|paid|no-show`, `POST /api/trips/{id}/start|position|simulate-step|complete`.
- **Cơ chế hoạt động**:
  - Khi duyệt chỗ hoặc đặt chỗ tự động duyệt, `BookingController._lock_trip()` thực thi khóa dòng `SELECT id FROM trips WITH (UPDLOCK, ROWLOCK)` trong SQL Server để loại bỏ hoàn toàn lỗi tranh chấp dữ liệu (race condition) gây âm ghế.
  - Khi tài xế bấm **Bắt đầu chuyến**, hệ thống tính ETA đến từng điểm đón của hành khách và phát sự kiện `trip_eta_update` qua `ConnectionHub`. Trong lúc di chuyển (hoặc bấm **Mô phỏng di chuyển** để demo), tọa độ xe di chuyển mượt trên bản đồ của cả tài xế lẫn hành khách.

### 4.5. Hệ thống tin nhắn nội bộ 1–1 & Cảnh báo hành trình thời gian thực
- **Backend**: `GET/POST /api/conversations`, `GET/POST /api/conversations/{id}/messages`, `POST /api/conversations/{id}/trip-alert`, WebSocket `/ws`.
- **Cơ chế hoạt động**: Tin nhắn và thông báo được lưu bền vững vào SQL Server đồng thời đẩy tức thì qua WebSocket cá nhân tới đúng tài xế và hành khách liên quan. Hệ thống tự động chèn thẻ trạng thái hành trình vào khung chat tại các mốc: đặt chỗ, chuẩn bị khởi hành, xe bắt đầu chạy, chuẩn bị kết thúc ($\ge 75\%$ lộ trình) và đã đến nơi.

### 4.6. Báo cáo thống kê & Quản trị hệ thống
- **Backend**: `GET /api/reports/personal`, `GET /api/reports/system`, `GET /api/reports/system/export.csv`, `GET /api/admin/users`, `PUT /api/admin/users/{id}/toggle-active`, `GET/PUT /api/admin/settings`.
- **Cơ chế hoạt động**: Thống kê thu nhập chỉ tổng hợp trên các chuyến đã hoàn thành (`COMPLETED`) để bảo đảm độ chính xác tài chính; hiển thị trực quan bằng biểu đồ cột hợp nhất (Tuần / Tháng / Năm / Theo từng tài xế) và cho phép Admin xuất file CSV. Khi Admin khóa một tài khoản, hệ thống lập tức ngắt WebSocket mã `4003` buộc phiên người dùng đó đăng xuất ngay tức thì.

---

## PHẦN 5: SẢN PHẨM ĐẦU RA VÀ HƯỚNG TRIỂN KHAI

### 5.1. Sản phẩm đầu ra hoàn chỉnh
1. **Mã nguồn ứng dụng Web hoàn chỉnh (`F:\PT_UngDung`)** được chuẩn hóa theo tiêu chuẩn kỹ sư phần mềm:
   - `backend/`: Mã nguồn Python FastAPI (kiến trúc 3 tầng OOP), bộ kiểm thử tự động `tests/test_api.py`, `Dockerfile`, `.dockerignore`.
   - `frontend/`: Mã nguồn ReactJS 18 + Tailwind CSS + Framer Motion + Leaflet, cấu hình `nginx.conf` Reverse Proxy, `Dockerfile`, `.dockerignore`.
   - `docker-compose.yml`, `start_docker.bat`, `start_app.bat`, `.gitignore`, `.env.example`, `README.md`.
2. **Cơ sở dữ liệu Microsoft SQL Server (`CarPoolingDB`)**: Đầy đủ 10 bảng chuẩn hóa và dữ liệu mẫu vận hành thực tế khu vực TP.HCM & các tỉnh lân cận.
3. **Bộ tài liệu phân tích thiết kế & báo cáo (`TaiLieu_BaoCao/`)**: Báo cáo tổng hợp, đặc tả UML và 4 sơ đồ PlantUML (Use Case, Class, Sequence, Activity).

### 5.2. Kiến trúc triển khai thực tế (Docker Compose + Nginx Reverse Proxy)
Ứng dụng được đóng gói thành 3 container phối hợp tự động qua [docker-compose.yml](file:///f:/PT_UngDung/docker-compose.yml):
- **Container `frontend` (Nginx `1.27-alpine`)**: Điểm truy cập công khai duy nhất tại cổng **`5173`**, phục vụ tệp tĩnh ReactJS và làm **Reverse Proxy** chuyển tiếp `/api/` và `/ws` vào mạng nội bộ.
- **Container `backend` (Python `3.12-slim` + ODBC Driver 18)**: Chạy máy chủ Uvicorn/FastAPI ở cổng nội bộ `8000` (không mở cổng ra ngoài, chống truy cập trái phép vào API/Docs). Khi khởi chạy lần đầu trên CSDL trống, tự động khởi tạo bảng cấu hình và tài khoản Quản trị viên mặc định.
- **Container `sqlserver` (SQL Server 2022 Express)**: Lưu trữ dữ liệu bền vững trong Docker Volume `sqlserver_data`, cô lập hoàn toàn cổng `1433` trong mạng nội bộ Docker (vừa bảo mật tuyệt đối vừa không xung đột cổng với SQL Server cài trên Windows).

### 5.3. Hướng triển khai mở rộng lên môi trường sản xuất (Production)
1. **Triển khai Cloud & Chứng chỉ HTTPS**: Đưa bộ `docker-compose.yml` lên VPS/Cloud (AWS EC2, Google Cloud, Azure hoặc Render/Railway), gắn tên miền và chứng chỉ SSL (Let's Encrypt / Cloudflare) để bật giao thức `https://` và `wss://`.
2. **Định vị GPS thực tế trên điện thoại**: Kích hoạt `navigator.geolocation.watchPosition()` trên kết nối HTTPS để cập nhật tọa độ xe thật liên tục 3–5 giây/lần.
3. **Mở rộng chịu tải đa máy chủ**: Tích hợp **Redis Pub/Sub** làm cầu nối cho `ConnectionHub` khi mở rộng nhiều container Backend song song.
4. **Phát triển ứng dụng di động (Mobile App)**: Tái sử dụng 100% RESTful API và WebSocket của Backend Python hiện có để kết nối trực tiếp với ứng dụng Flutter / React Native mà không cần viết lại máy chủ.

---

## PHẦN 6: KẾT QUẢ ĐẠT ĐƯỢC

### 6.1. Kết quả kiểm thử và chất lượng mã nguồn
Toàn bộ hệ thống đã được rà soát mã nguồn thừa, làm sạch cấu trúc thư mục và kiểm chứng bằng các công cụ tự động:

| Hạng mục kiểm chứng | Công cụ / Phương thức | Kết quả thực tế |
| :--- | :--- | :--- |
| **Phân tích tĩnh mã nguồn Python** | `pyflakes app tests` | **0 lỗi, 0 cảnh báo** (`exit code 0`) |
| **Kiểm thử tích hợp API & Nghiệp vụ** | `pytest tests/test_api.py -q` | **6/6 kịch bản PASS** (Định tuyến OSRM, Phân quyền báo cáo & CSV, Kiểm tra hợp lệ chuyến & Tìm kiếm, Luồng đầy đủ Đặt chỗ → Duyệt → Chat WebSocket → Bắt đầu/ETA → Mô phỏng di chuyển → Hoàn thành → Đánh giá 2 chiều, Chống âm ghế & Hủy cascade, Khóa/mở tài khoản tức thì) |
| **Đóng gói giao diện Frontend** | `npm run build` (Vite 6) | **Thành công 0 lỗi** (`2.067` modules) |
| **Kiểm tra cấu hình Docker** | `docker compose config --quiet` | **Hợp lệ** (`exit code 0`) |
| **Đo hiệu năng thực tế qua Docker Nginx** | `GET /api/trips` & `POST /api/auth/login` trên `http://localhost:5173` | Phản hồi trung bình **~200–225 ms**; cổng `8000` và `1433` được cô lập hoàn toàn khỏi bên ngoài |

### 6.2. Đánh giá chung
- **Ưu điểm đạt được**:
  - Hoàn thành đầy đủ 100% các chức năng nghiệp vụ và 4 yêu cầu kỹ thuật của đề tài **HTTT25**.
  - Áp dụng thực chất tư duy **Phân tích & Thiết kế Hướng Đối Tượng (OOAD)** xuyên suốt từ sơ đồ UML đến mã nguồn Python 3 tầng và CSDL SQL Server.
  - Xử lý triệt để các bài toán khó trong thực tế: chống đặt quá ghế đồng thời (`UPDLOCK, ROWLOCK`), tìm kiếm dọc tuyến polyline, cập nhật ETA & chat thời gian thực qua WebSocket, phân quyền bảo mật 3 cấp và đóng gói triển khai 1 cổng bằng Docker.
- **Hạn chế và hướng hoàn thiện**:
  - Hiện chưa tích hợp cổng thanh toán trực tuyến thực (VNPay/MoMo), đang dừng ở xác nhận thanh toán chi phí chia sẻ trực tiếp giữa tài xế và hành khách.
  - Định tuyến mặc định dùng OSRM miễn phí (ước lượng kẹt xe bằng hệ số giờ cao điểm cấu hình được); có thể nâng cấp sang Google Routes API khi có khóa API thương mại nhờ kiến trúc `Strategy Pattern` đã chuẩn bị sẵn.
