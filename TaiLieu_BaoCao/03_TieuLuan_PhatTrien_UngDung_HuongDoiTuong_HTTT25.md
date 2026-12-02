# TIỂU LUẬN MÔN HỌC: PHÁT TRIỂN ỨNG DỤNG HƯỚNG ĐỐI TƯỢNG
## ĐỀ TÀI 25: PHÂN TÍCH, THIẾT KẾ VÀ XÂY DỰNG ỨNG DỤNG QUẢN LÝ CHIA SẺ CHUYẾN XE (CAR POOLING – HTTT25)

---

### BẢNG DANH MỤC CÁC TỪ VIẾT TẮT

| Từ viết tắt | Tiếng Anh | Tiếng Việt |
| :--- | :--- | :--- |
| **UML** | Unified Modeling Language | Ngôn ngữ mô hình hóa thống nhất |
| **UC** | Use Case | Ca sử dụng / Trường hợp sử dụng |
| **SDLC** | Software Development Life Cycle | Chu trình phát triển phần mềm |
| **RUP** | Rational Unified Process | Tiến trình phát triển hợp nhất |
| **OOA / OOD / OOP** | Object-Oriented Analysis / Design / Programming | Phân tích / Thiết kế / Lập trình hướng đối tượng |
| **ORM** | Object-Relational Mapping | Ánh xạ đối tượng – quan hệ |
| **DTO** | Data Transfer Object | Đối tượng truyền tải dữ liệu |
| **API / REST** | Application Programming Interface / Representational State Transfer | Giao diện lập trình ứng dụng theo kiến trúc REST |
| **JWT** | JSON Web Token | Chuỗi mã hóa xác thực phiên làm việc |
| **RBAC** | Role-Based Access Control | Kiểm soát truy cập dựa trên vai trò |
| **ETA** | Estimated Time of Arrival | Thời gian dự kiến đến nơi |
| **CSDL** | Database | Cơ sở dữ liệu |

---

## CHƯƠNG 1: TỔNG QUAN ĐỀ TÀI, MỤC TIÊU VÀ CƠ SỞ LÝ THUYẾT PHÁT TRIỂN HƯỚNG ĐỐI TƯỢNG

### 1.1. Bối cảnh thực tiễn và bài toán Chia sẻ chuyến xe (Car Pooling – HTTT25)
Tại khu vực TP. Hồ Chí Minh và các tỉnh lân cận (Bình Dương, Đồng Nai, Long An, Bà Rịa – Vũng Tàu, Tây Ninh), nhu cầu đi lại hằng ngày của nhân viên văn phòng, sinh viên và người dân giữa các khu đô thị (Vinhomes Grand Park, Phú Mỹ Hưng, Khu Công nghệ cao, Trung tâm Quận 1, Sân bay Tân Sơn Nhất, Thủ Dầu Một, Biên Hòa...) là rất lớn. Thực tế cho thấy phần lớn ô tô cá nhân chỉ có 1–2 người ngồi, để trống 3–6 ghế mỗi chuyến, gây lãng phí chi phí xăng xe, cầu đường và gia tăng mật độ giao thông.

Đề tài **25 – Ứng dụng Quản lý Chia sẻ Chuyến xe (Car Pooling – HTTT25)** với tên sản phẩm **XeChung** được xây dựng để giải quyết trực tiếp bài toán trên: tạo ra một nền tảng Web hiện đại cho phép người có xe cá nhân còn ghế trống (**Tài xế**) đăng tin chia sẻ lộ trình, và khách hàng/đồng nghiệp có chung tuyến đường (**Hành khách**) tìm kiếm, đặt chỗ, trao đổi trực tiếp qua tin nhắn thời gian thực và theo dõi tiến độ chuyến đi trên bản đồ số.

### 1.2. Mục tiêu của đề tài và mức độ đáp ứng yêu cầu môn học
- **Mục tiêu kỹ thuật cốt lõi**: Tích hợp chặt chẽ giao diện **Frontend (ReactJS 18)** với máy chủ **Backend (Python 3.12 – FastAPI)** thông qua hệ thống **RESTful API**, xác thực **JWT** và kênh **WebSocket** xử lý dữ liệu thời gian thực, kết nối hệ quản trị CSDL **Microsoft SQL Server (`CarPoolingDB`)**.
- **Mục tiêu nghiệp vụ**: Hoàn thiện trọn vẹn 6 nhóm chức năng: (1) Xác thực & phân quyền 3 cấp; (2) Đăng tin chuyến đi kèm định tuyến bản đồ thực tế; (3) Tìm kiếm chuyến xe theo lộ trình/bán kính & Tin tìm xe; (4) Quản lý đặt chỗ chống bán quá ghế & Theo dõi ETA; (5) Tin nhắn nội bộ 1–1 & Cảnh báo hành trình thời gian thực; (6) Báo cáo thống kê trực quan & Quản trị hệ thống.
- **Đối chiếu 4 yêu cầu cơ bản của môn học**:
  1. *Thiết lập môi trường & vẽ đầy đủ 4 sơ đồ UML (UC, Lớp, Tuần tự, Hoạt động)* → Hoàn thiện môi trường Python 3.12 + Node 20 + SQL Server + Docker Compose; vẽ đầy đủ 4 sơ đồ PlantUML tại [Sodo_UML/](file:///f:/PT_UngDung/TaiLieu_BaoCao/Sodo_UML).
  2. *Hoàn thiện RESTful API và Xác thực (JWT)* → Xây dựng >35 endpoint RESTful API chuẩn HTTP, xác thực JWT Bearer (`HS256`) + Bcrypt, kiểm tra trạng thái khóa tài khoản thời gian thực.
  3. *Kết nối Frontend (ReactJS) với Backend qua API* → Kết nối đồng bộ qua Axios Interceptor và WebSocket `/ws`, đóng gói qua Nginx Reverse Proxy 1 cổng duy nhất.
  4. *Ngôn ngữ lập trình chính: Python* → Toàn bộ tầng xử lý nghiệp vụ hướng đối tượng, ORM SQLAlchemy, định tuyến OSRM, thống kê và bộ kiểm thử tự động `pytest` được viết bằng Python.

### 1.3. Cơ sở lý thuyết về Mô hình hóa, SDLC và So sánh Hướng chức năng vs. Hướng đối tượng

#### 1.3.1. Tính trực quan và vai trò của Mô hình trừu tượng trong phát triển phần mềm
Theo tài liệu học phần [2], một trong những nguyên nhân dẫn đến *"Cuộc khủng hoảng phần mềm"* là nhiều dự án **bắt tay vào viết code quá sớm** mà bỏ qua giai đoạn xây dựng mô hình trừu tượng. *Mô hình (Model)* là kết quả của sự trừu tượng hóa nhằm lọc bỏ chi tiết vụn vặt, làm nổi bật cấu trúc và hành vi cốt yếu của hệ thống phức tạp, giúp các bên liên quan (*Khách hàng, Chuyên gia lĩnh vực, Nhà phân tích, Nhà thiết kế, Lập trình viên*) có chung một ngôn ngữ giao tiếp trực quan trước khi lập trình.

#### 1.3.2. Chu trình phát triển phần mềm (SDLC / Tiến trình RUP lặp)
Thay vì làm một lần tuyến tính dễ phát sinh sai sót muộn, dự án **XeChung** áp dụng **Chu trình phát triển phần mềm hướng đối tượng mang tính vòng lặp** (theo tinh thần Tiến trình hợp nhất **RUP** trong tài liệu [1], [2]):
1. **Nghiên cứu sơ bộ (Preliminary Investigation)**: Xác định bài toán Car Pooling, phạm vi địa lý TP.HCM & vùng phụ cận, chọn stack công nghệ Python FastAPI + ReactJS + SQL Server + OSRM.
2. **Phân tích hướng đối tượng (OOA)**: Nắm bắt yêu cầu người dùng bằng Mô hình Ca sử dụng (Use Case) và tìm ra các lớp đối tượng đời thực (`User`, `Vehicle`, `Trip`, `Booking`...) mà chưa phụ thuộc chi tiết kỹ thuật.
3. **Thiết kế hướng đối tượng (OOD)**: Mở rộng mô hình phân tích thành giải pháp kỹ thuật hoàn chỉnh: kiến trúc 3 tầng Jacobson, ánh xạ lớp sang 10 bảng SQL Server, thiết kế giao diện 7 màn hình Responsive và kiến trúc triển khai Docker.
4. **Lập trình hướng đối tượng (OOP)**: Chuyển đổi các lớp thiết kế thành mã nguồn Python & ReactJS thực thi được.
5. **Thử nghiệm 4 mức gắn với UML (`Unit`, `Integration`, `System`, `Acceptance`)** và **Triển khai – Bảo trì** (dọn mã nguồn thừa, tối ưu Reverse Proxy, nâng cấp UX iOS).

#### 1.3.3. Tại sao dự án XeChung chọn Phương pháp Hướng đối tượng thay vì Hướng chức năng?
Theo phân tích trong [1] và [2]:
- **Phương pháp hướng chức năng (tiếp cận xoay quanh dữ liệu)**: Tách rời dữ liệu và hàm xử lý. Khi quy tắc nghiệp vụ thay đổi — ví dụ: thêm cơ chế tự động duyệt chỗ (`auto_accept`), bổ sung khóa chống bán quá ghế, hay đổi dịch vụ định tuyến bản đồ từ OSRM sang Google Routes — lập trình viên phải sửa rải rác ở hàng chục hàm thủ tục khác nhau, rất dễ phát sinh lỗi dây chuyền.
- **Phương pháp hướng đối tượng (OOA/OOD/OOP)**: Tập trung đồng thời vào cả **thông tin (thuộc tính)** lẫn **cách hoạt động (ứng xử/phương thức)** của từng thực thể đời thực. Trong **XeChung**:
  - Đối tượng `Vehicle` tự biết sức chứa ghế khách hợp lệ (`max_shared_seats = seat_capacity - 1`);
  - Đối tượng `Trip` tự bảo vệ tính toàn vẹn số ghế trống (`reserve_seats`, `release_seats`) và tự chuyển trạng thái `OPEN ↔ FULL`;
  - Các nhà cung cấp bản đồ kế thừa cùng lớp trừu tượng `RoutingProvider` để dễ dàng thay thế nhau mà không sửa logic đặt chuyến.
  Nhờ đó hệ thống đạt được 3 ưu điểm lớn nhất của mô hình hướng đối tượng: **Tính tái sử dụng (`Reusable`)**, **Tính thích ứng (`Adaptability`)** và **Tính mở rộng (`Extensibility`)**.

### 1.4. Ngôn ngữ mô hình hóa UML: 5 Hướng nhìn và 3 Cơ chế mở rộng áp dụng vào XeChung
Một hệ thống phần mềm phức tạp không thể diễn tả trọn vẹn chỉ trong một bản vẽ duy nhất. UML giải quyết vấn đề này bằng cách tổ chức mô hình thành **5 Hướng nhìn (`Views`)** bổ trợ nhất quán lẫn nhau [1], [2]:

| Hướng nhìn UML | Nội dung lý thuyết | Hiện thực hóa cụ thể trong dự án XeChung |
| :--- | :--- | :--- |
| **1. Hướng nhìn Ca sử dụng (`Use Case View`)** | Góc nhìn từ bên ngoài của các tác nhân; định nghĩa chức năng hệ thống phải cung cấp và làm căn cứ cho System Testing. | 14 Use Case phân theo 3 cấp quyền (`GUEST`, `USER`, `ADMIN`) tại [01_use_case_diagram.puml](file:///f:/PT_UngDung/TaiLieu_BaoCao/Sodo_UML/01_use_case_diagram.puml). |
| **2. Hướng nhìn Logic (`Logical View`)** | Cấu trúc tĩnh (lớp, quan hệ) và hành vi động bên trong hệ thống để thực thi các Use Case. | Biểu đồ lớp ([02_class_diagram.puml](file:///f:/PT_UngDung/TaiLieu_BaoCao/Sodo_UML/02_class_diagram.puml)), Biểu đồ tuần tự ([03_sequence_diagrams.puml](file:///f:/PT_UngDung/TaiLieu_BaoCao/Sodo_UML/03_sequence_diagrams.puml)), Biểu đồ hoạt động ([04_activity_diagrams.puml](file:///f:/PT_UngDung/TaiLieu_BaoCao/Sodo_UML/04_activity_diagrams.puml)) và máy trạng thái `Trip`/`Booking`. |
| **3. Hướng nhìn Thành phần (`Component View`)** | Tổ chức các module mã nguồn vật lý và quan hệ phụ thuộc giữa chúng. | Tách biệt phân hệ `frontend/` (`api`, `components`, `context`, `pages`, `utils`) và `backend/app/` (`core`, `models`, `schemas`, `services`, `routers`). |
| **4. Hướng nhìn Song song (`Concurrency View`)** | Quản lý đa tiến trình, sự kiện bất đồng bộ và đồng bộ hóa truy cập tài nguyên chung. | `ConnectionHub` (WebSocket `asyncio`), tiến trình nền `_expiry_worker()` chạy chu kỳ 60 giây quét quá hạn, và khóa dòng SQL Server `WITH (UPDLOCK, ROWLOCK)` chống tranh chấp ghế. |
| **5. Hướng nhìn Triển khai (`Deployment View`)** | Ánh xạ phần mềm lên hạ tầng vật lý / nút mạng. | 3 container trong [docker-compose.yml](file:///f:/PT_UngDung/docker-compose.yml): `frontend` (Nginx Reverse Proxy `:5173`), `backend` (FastAPI nội bộ `:8000`), `sqlserver` (SQL Server 2022 nội bộ `:1433`). |

**3 Cơ chế mở rộng UML đã vận dụng**:
- **Khuôn mẫu (`Stereotype <<>>`)**: Phân loại lớp rõ ràng theo `<<Actor>>`, `<<boundary>>`, `<<control>>`, `<<entity>>`, `<<uses>>`, `<<extends>>`.
- **Giá trị đính kèm (`Tagged Value {}`)**: `{ordered}` (danh sách tin nhắn theo `sent_at`, danh sách chuyến theo thứ tự ưu tiên thời gian thực hiện), `{abstract}` trên `RoutingProvider`.
- **Hạn chế (`Constraint {}`)**: `{0 <= available_seats <= total_seats <= min(32, vehicle.seat_capacity - 1)}`, `{distance(origin, dest) >= 0.5 km}`, `{unique(trip_id, passenger_id)}` trên `Conversation`, `{unique(booking_id, reviewer_id)}` trên `Review`.

---

## CHƯƠNG 2: PHÂN TÍCH HƯỚNG ĐỐI TƯỢNG (OOA) — ĐẶC TẢ NGƯỜI DÙNG & MÔ HÌNH CA SỬ DỤNG

### 2.1. Lý thuyết Mô hình hóa Use Case và Ranh giới hệ thống XeChung
Theo lý thuyết của **Ivar Jacobson** [2], mô hình Use Case coi hệ thống như một **"hộp đen"** (*black box*) giao tiếp với các thực thể bên ngoài gọi là **Tác nhân (`Actor`)**. Mỗi Use Case phải đại diện cho một **chức năng trọn vẹn** mang lại giá trị cụ thể quan sát được cho tác nhân, không vụn vặt như lời gọi hàm lập trình. Các tác nhân và Use Case đều là **lớp**; mỗi lần thực thi cụ thể với dữ liệu thực tế gọi là một **cảnh kịch (`Scenario`)**.

Trong **XeChung**, ranh giới hệ thống bao trọn toàn bộ nghiệp vụ chia sẻ chuyến đi từ lúc đăng ký tài khoản, quản lý phương tiện, đăng/tìm chuyến, đặt/duyệt chỗ, theo dõi vị trí & ETA, nhắn tin 1–1, đến báo cáo thống kê và quản trị; đồng thời giao tiếp với các **tác nhân là hệ thống bên ngoài** (dịch vụ bản đồ OSRM, Photon, Nominatim).

### 2.2. Phân loại Tác nhân & Phân quyền 3 cấp bảo mật
Đúng với nguyên lý trong [2] (*"Một tác nhân là một vai trò chứ không phải một cá nhân cụ thể; một người có thể đóng nhiều vai trò khác nhau"*), hệ thống XeChung tổ chức phân cấp tác nhân và 3 cấp quyền truy cập chặt chẽ:

| Cấp quyền | Tác nhân (Phân loại theo UML) | Phạm vi chức năng & Ràng buộc bảo mật trong XeChung |
| :-: | :--- | :--- |
| **Cấp 1** | **Khách vãng lai (`Guest`)** *(Chính, Chủ động)* | Xem tự do trang Tìm kiếm chuyến xe (`/`), xem tuyến đường bản đồ và truy cập `/login`. Mọi thao tác nghiệp vụ (đặt chỗ, nhắn tin, đăng tin tìm xe, mở `/bookings`, `/messages`, `/post-trip`) đều tự động chuyển hướng yêu cầu Đăng nhập/Đăng ký. |
| **Cấp 2** | **Hành khách (`Passenger`)** & **Tài xế (`Driver`)** *(Chính, Chủ động — cùng kế thừa `User`)* | Dùng chung 1 tài khoản `role = "USER"`, chuyển đổi linh hoạt chế độ **Hành khách ↔ Tài xế** ngay trong Hồ sơ (`/profile`) hoặc trang Quản lý chuyến (`/bookings`). Chỉ thao tác trên đối tượng thuộc quyền sở hữu của mình; **tuyệt đối không thấy menu và bị chặn hoàn toàn truy cập `/admin`** (`403 Forbidden`). |
| **Cấp 3** | **Quản trị viên (`Admin`)** *(Phụ, Chủ động — kế thừa `User`)* | Quyền quản trị tối cao (`role = "ADMIN"`): Xem thống kê thu nhập toàn ứng dụng & từng tài xế, xuất CSV, khóa/mở khóa tài khoản thời gian thực, xác minh xe và cấu hình 18 tham số vận hành (`app_settings`). |
| **Ngoại vi** | **OSRM / Photon / Nominatim** *(Hệ thống ngoài, Thụ động)* | Trả về gợi ý địa chỉ, địa chỉ ngược từ tọa độ GPS và dữ liệu tuyến đường bộ polyline thực tế. |

### 2.3. Yêu cầu Chức năng (FR) và Yêu cầu Phi chức năng (NFR)
- **Yêu cầu chức năng**:
  - `FR-01`: Đăng ký, đăng nhập JWT, đổi mật khẩu, quản lý hồ sơ, chuyển đổi chế độ vai trò & giao diện Sáng/Tối, xem đánh giá nhận được có phân trang 10 mục/lần.
  - `FR-02`: Quản lý phương tiện (tối đa 33 chỗ, chia sẻ tối đa 32 ghế khách); đăng tin chuyến đi kèm gợi ý địa chỉ, chạm bản đồ, chọn 2–3 tuyến đường bộ OSRM, tính giá gợi ý & ETA giờ cao điểm; sửa, nhân bản sang nhiều ngày và hủy chuyến.
  - `FR-03`: Tìm kiếm chuyến xe không dấu hoặc theo bán kính hành lang lộ trình ($1, 3, 5, 10$ km), sắp xếp theo giờ/giá/đánh giá/khoảng cách; đăng tin tìm xe (`RideRequest`) và mời đi chung.
  - `FR-04`: Đặt chỗ kèm điểm đón/trả, đổi điểm đón/số ghế trước giờ chạy, hủy chỗ kèm chip lý do nhanh; tài xế xem sơ đồ ghế `TripSeatMap`, duyệt/từ chối khách (chống bán quá ghế), xác nhận thu tiền, đánh dấu vắng mặt (`NO_SHOW`), bắt đầu chuyến, mô phỏng/cập nhật GPS và hoàn thành chuyến để đánh giá 2 chiều.
  - `FR-05`: Tin nhắn nội bộ 1–1 riêng theo từng chuyến, thanh tiến trình 4 chặng hành trình, nút gửi cảnh báo 1 chạm, tự động phát thẻ hành trình và chuông thông báo realtime qua WebSocket.
  - `FR-06`: Thống kê thu nhập bằng biểu đồ cột hợp nhất (Tuần/Tháng/Năm; toàn hệ thống & theo từng tài xế) và xuất file CSV chuẩn Excel.
  - `FR-07`: Quản trị tài khoản (khóa/mở khóa ngắt phiên ngay lập tức) và cấu hình 18 tham số hệ thống (`app_settings`).
- **Yêu cầu phi chức năng**:
  - *Bảo mật*: Mật khẩu băm Bcrypt; JWT kiểm tra `is_active` tức thì; cô lập cổng Backend (`8000`) và SQL Server (`1433`) khỏi bên ngoài bằng Docker Nginx Reverse Proxy.
  - *Tính đồng thời & Toàn vẹn*: Chống race condition khi đặt/duyệt ghế bằng khóa dòng SQL Server (`UPDLOCK, ROWLOCK`); tự động quét quá hạn mỗi 60 giây.
  - *Hiệu năng & Trải nghiệm*: Thời gian phản hồi API `< 250 ms`; giao diện Responsive cân bằng Desktop & Mobile, hiệu ứng chuyển động mượt trên GPU chuẩn iOS.

### 2.4. Đặc tả chi tiết 4 Use Case cốt lõi (Theo mẫu chuẩn Giáo trình [2])

#### 2.4.1. Đặc tả `UC03`: Đăng tin chuyến đi kèm xem trước lộ trình OSRM
- **Tác nhân**: Tài xế (`Driver`), hệ thống ngoài `OSRM / Photon / Nominatim`.
- **Điều kiện trước đó**: Tài xế đã đăng nhập hợp lệ và có ít nhất 1 phương tiện trong danh sách xe cá nhân.
- **Dòng hành động chính (`Basic Course`)**:
  1. Tài xế truy cập `/post-trip`, chọn xe (hoặc thêm xe mới ngay tại Bước 1).
  2. Tài xế chọn Điểm đi và Điểm đến bằng ô tìm kiếm địa chỉ (`PlaceSearchInput` gọi `/api/places/search`), nút định vị GPS, hoặc nhấp trực tiếp trên bản đồ (`RouteMap` gọi `/api/places/reverse`).
  3. Hệ thống tự động gọi `POST /api/routes/preview` → `RoutingService` trả về 2–3 tuyến đường bộ thật kèm khoảng cách, thời gian dự kiến đã nhân hệ số giờ cao điểm (`traffic_factor`) và gợi ý mức chi phí/ghế.
  4. Tài xế chọn giờ khởi hành (có nút chọn nhanh `+1 giờ nữa`, `17:30 chiều`, `07:30 sáng mai`), số ghế chia sẻ, giá/ghế, bật/tắt `auto_accept` và bấm **Đăng chuyến**.
  5. `TripController.create_trip` kiểm tra toàn bộ quy tắc nghiệp vụ: giờ đi > hiện tại + `min_lead_minutes` (30 phút), khoảng cách $\ge 500$ m, `vehicle.validate_seat_capacity(total_seats)`, không trùng khung giờ với chuyến khác của tài xế (`_check_driver_overlap`) → lưu đối tượng `Trip` (`status = OPEN`) vào SQL Server.
- **Dòng hành động thay thế & Điều kiện gây lỗi**:
  - *Lỗi mạng OSRM*: `RoutingService` tự động chuyển đa hình sang `StraightLineProvider` ước tính theo đường thẳng Haversine để không gián đoạn việc đăng chuyến.
  - *Vi phạm ràng buộc*: Đăng giờ trong quá khứ, chọn số ghế vượt quá `seat_capacity - 1`, hoặc trùng khung giờ chuyến đã đăng → trả mã `400 Bad Request` kèm thông báo tiếng Việt rõ ràng.

#### 2.4.2. Đặc tả `UC05`: Tìm kiếm chuyến xe theo hành lang lộ trình & Tin tìm xe
- **Tác nhân**: Khách vãng lai (`Guest`), Hành khách (`Passenger`).
- **Dòng hành động chính (`Basic Course`)**:
  1. Người dùng vào trang chủ (`/`), nhập điểm đón/đến (hoặc để trống xem tất cả), chọn bán kính quanh tuyến ($1, 3, 5, 10$ km), ngày đi, số ghế tối thiểu và tiêu chí sắp xếp.
  2. `TripController.search_trips` quét quá hạn (`ExpiryService.sweep`), lọc các chuyến `OPEN` còn đủ ghế, sau đó áp dụng thuật toán so khớp:
     - Nếu có tọa độ: kiểm tra khoảng cách điểm đầu/cuối (`ENDPOINT`) hoặc kiểm tra **đón dọc đường (`CORRIDOR`)** qua hàm `polyline_match()` (điểm đón và điểm trả cùng cách đường polyline $\le$ bán kính và chỉ số đỉnh trả lớn hơn chỉ số đỉnh đón).
     - Nếu tìm bằng chữ: chuẩn hóa không dấu tiếng Việt (`normalize_text`, chuyển `đ → d`).
  3. Giao diện hiển thị danh sách thẻ chuyến xe (60%) song song bản đồ lộ trình (40%) kèm nhãn *"Đón dọc đường (cách X km)"* hoặc *"Cách bạn X km"*.
- **Dòng thay thế (`Normal Alternative`)**: Nếu chưa có chuyến phù hợp, hành khách chuyển sang tab **Khách đang tìm xe** đăng `RideRequest` để tài xế cùng chiều bấm **Mời đi chung**.

#### 2.4.3. Đặc tả `UC07` – `UC08`: Đặt chỗ & Duyệt chỗ chống bán quá ghế
- **Tác nhân**: Hành khách (`Passenger`), Tài xế (`Driver`).
- **Điều kiện trước đó**: Hành khách đã đăng nhập; chuyến xe ở trạng thái `OPEN`, còn đủ ghế và chưa khởi hành.
- **Dòng hành động chính (`Basic Course`)**:
  1. Hành khách bấm **Đặt chỗ**, chọn số ghế và điểm đón/trả trên hộp thoại `IosBottomSheet` rồi xác nhận (`POST /api/bookings`).
  2. `BookingController.request_booking` khóa dòng chuyến xe (`_lock_trip`), kiểm tra khách không phải chủ chuyến, chưa đặt trùng chuyến, không trùng khung giờ (`_check_passenger_overlap`) và kiểm tra độ lệch điểm đón/trả khỏi polyline $\le$ `max_pickup_detour_km`.
  3. Tạo đối tượng `Booking` (`PENDING`), tính `expires_at`, gửi thông báo realtime và tự tạo hội thoại 1–1 kèm thẻ thông báo đặt chỗ.
  4. Tài xế xem sơ đồ ghế `TripSeatMap` trong `/bookings` và bấm **Nhận khách** (`POST /api/bookings/{id}/approve`) → Hệ thống khóa dòng `trips WITH (UPDLOCK, ROWLOCK)`, gọi `trip.reserve_seats(b.seats_booked)`, chuyển booking sang `CONFIRMED`, mở khóa số điện thoại hai bên và thông báo realtime.
- **Dòng thay thế & Điều kiện gây lỗi**:
  - *Chế độ tự động nhận khách (`auto_accept = True`)*: Hệ thống lập tức gọi `trip.reserve_seats` và chuyển `CONFIRMED` ngay khi khách đặt.
  - *Chỉnh sửa / Hủy chỗ*: Trước khi xe chạy, hành khách có thể gọi `PUT /api/bookings/{id}` đổi điểm đón/trả/số ghế, hoặc hủy kèm lý do (tự động hoàn ghế qua `trip.release_seats`).
  - *Tranh chấp ghế cuối*: Hai khách đặt đồng thời → khóa dòng SQL Server tuần tự hóa giao dịch, khách thứ hai nhận lỗi `400 Bad Request`, tuyệt đối không âm ghế.

#### 2.4.4. Đặc tả `UC09` & `UC11`: Bắt đầu chuyến, Cập nhật ETA và Nhắn tin 1–1 thời gian thực
- **Tác nhân**: Tài xế (`Driver`), Hành khách (`Passenger`).
- **Dòng hành động chính (`Basic Course`)**:
  1. Trong khung giờ khởi hành (`start_window_minutes`), tài xế bấm **Bắt đầu chuyến** (`POST /api/trips/{id}/start`) → `Trip` chuyển `IN_PROGRESS`, tính lại `initial_eta_at` và `pickup_eta_at` cho từng khách `CONFIRMED`, tự chuyển các booking `PENDING` còn sót sang `EXPIRED`.
  2. `ConnectionHub` phát sự kiện `trip_eta_update` qua WebSocket `/ws` và tự động chèn thẻ `[THÔNG BÁO HÀNH TRÌNH · XE ĐÃ KHỞI HÀNH]` vào hội thoại 1–1.
  3. Trong quá trình di chuyển (`POST /api/trips/{id}/position` hoặc nút **Mô phỏng di chuyển** / **Di chuyển tiếp**), hệ thống tính tiến độ `progress_pct`, `remaining_duration_sec`, `eta_at` theo thời gian thực. Khi đạt $\ge 75\%$ quãng đường, tự động phát thẻ `[CHUẨN BỊ KẾT THÚC]`.
  4. Hai bên có thể nhắn tin trực tiếp hoặc bấm dãy nút cảnh báo hành trình 1 chạm (`Đã tới điểm đón`, `Tôi đã sẵn sàng ở điểm đón`, `Đã lên xe an toàn`...).
  5. Tài xế bấm **Hoàn thành chuyến** (`POST /api/trips/{id}/complete`) → `Trip` và các `Booking` chuyển `COMPLETED`, phát thẻ `[ĐÃ ĐẾN NƠI]` và mở nút **Đánh giá 1–5 sao** hai chiều.

### 2.5. Thực hiện Use Case bằng 3 loại đối tượng của Ivar Jacobson (Boundary – Control – Entity)
Theo giáo trình [1], [2], trách nhiệm thực thi mọi Use Case được phân bổ nhất quán cho 3 khuôn mẫu đối tượng:
- **`<<boundary>>` (Đối tượng Biên)**: Giao tiếp giữa tác nhân và hệ thống — gồm 7 trang ReactJS (`frontend/src/pages/`), 3 component dùng chung (`Navbar`, `RouteMap`, `PlaceSearchInput`), cổng RESTful API & WebSocket ([api.py](file:///f:/PT_UngDung/backend/app/routers/api.py)) và các lược đồ vào/ra ([dto.py](file:///f:/PT_UngDung/backend/app/schemas/dto.py)).
- **`<<control>>` (Đối tượng Chỉ huy)**: Điều phối nghiệp vụ — gồm 11 dịch vụ chuyên biệt trong `backend/app/services/` (`AuthController`, `VehicleController`, `TripController`, `BookingController`, `ChatService`, `RideRequestService`, `ReportController`, `RoutingService`, `GeocodingService`, `ExpiryService`, `NotificationService`, `SettingsService`, `ConnectionHub`).
- **`<<entity>>` (Đối tượng Thực thể)**: Dữ liệu trường tồn (`persistent`) tham gia nhiều Use Case — gồm 10 lớp ORM trong [entities.py](file:///f:/PT_UngDung/backend/app/models/entities.py).

---

## CHƯƠNG 3: MÔ HÌNH ĐỐI TƯỢNG, MÔ HÌNH ĐỘNG VÀ THIẾT KẾ HƯỚNG ĐỐI TƯỢNG (OOD)

### 3.1. Lý thuyết Tìm lớp và Quá trình Thanh lọc Lớp ứng cử viên trong XeChung
Theo Chương 5 tài liệu [2] và Chương 3.3 tài liệu [1], việc xác định lớp thực hiện qua chu trình lặp gồm 3 bước:
1. **Nhận diện Khái niệm then chốt (`Key Abstraction`) & Lớp ứng cử viên (`Candidate Classes`)**: Phân tích danh từ trong đặc tả đề tài, Use Case và Input/Output thu được 18 ứng cử viên ban đầu: *Người dùng, Tài xế, Hành khách, Quản trị viên, Phương tiện, Biển số, Chuyến xe, Tuyến đường, Ghế ngồi, Phiếu đặt chỗ, Hội thoại, Tin nhắn, Đánh giá, Thông báo, Tin tìm xe, Cấu hình hệ thống, Bản đồ, Cổng thanh toán*.
2. **Thanh lọc các lớp ứng cử viên không thích hợp** (đúng 4 tiêu chí trong tài liệu [2], tr. 76–77):
   - *Loại bỏ lớp chỉ là Vai trò (`Role`)*: `Tài xế`, `Hành khách`, `Quản trị viên` được gộp về lớp chính duy nhất **`User`** (với thuộc tính `role` và 2 bộ điểm uy tín riêng) vì cùng một người dùng thực tế vừa có thể lái xe vừa có thể đi chung xe.
   - *Loại bỏ thuộc tính nhầm thành lớp*: `Biển số`, `Ghế ngồi`, `Tuyến đường` là thuộc tính của `Vehicle` và `Trip` (`license_plate`, `total_seats`, `available_seats`, `route_polyline`).
   - *Loại bỏ lớp ngoài phạm vi hệ thống*: `Bản đồ vệ tinh` là tác nhân hệ thống ngoài; `Cổng thanh toán ngân hàng` nằm ngoài phạm vi phiên bản hiện tại (thay bằng cờ `is_paid`/`paid_at` trên `Booking`).
3. **Kết quả tinh chế**: Thu được đúng **10 lớp thực thể (`<<entity>>`)** súc tích, mỗi lớp giữ một chủ đề duy nhất: `User`, `Vehicle`, `Trip`, `Booking`, `Conversation`, `Message`, `Review`, `Notification`, `RideRequest`, `AppSetting`.

### 3.2. Phân tích 3 đặc tính của Đối tượng (State – Behaviour – Identity) & Visibility
Theo lý thuyết [2] (tr. 67–68, 78), mỗi đối tượng luôn sở hữu 3 đặc tính nền tảng:
- **Sự nhận diện (`Identity`)**: Khóa chính `id` tự tăng phân biệt từng đối tượng riêng biệt (hai chuyến xe cùng tuyến, cùng giá chạy hai ngày khác nhau vẫn là 2 thực thể độc lập).
- **Trạng thái (`State`)**: Tổ hợp giá trị các thuộc tính tại một thời điểm (VD: `Trip.status`, `Trip.available_seats`, `Trip.progress_pct`, `Booking.status`, `Booking.is_paid`, `User.is_active`).
- **Ứng xử (`Behaviour`)**: Các phương thức thay đổi trạng thái an toàn ngay trên đối tượng:
  - `User`: `+ apply_rating(score, as_driver)`
  - `Vehicle`: `+ max_shared_seats`, `+ validate_seat_capacity(requested_seats)`
  - `Trip`: `+ can_book(requested_seats)`, `+ reserve_seats(seats)`, `+ release_seats(seats)`, `+ planned_end`
- **Mức độ trông thấy (`Visibility`)**: Công cộng (`+`) cho các giao diện dịch vụ (`create_trip`, `request_booking`, `approve`); riêng tư (`-`) cho các hàm trợ giúp nội bộ (`_check_driver_overlap`, `_lock_trip`, `_enrich_contacts`, `_compute_route_fields`).

### 3.3. Phân tích 4 loại Quan hệ giữa các Lớp trong XeChung (Theo Chương 5 Tài liệu [2])
1. **Quan hệ Liên hệ (`Association`)**:
   - *Vai trò (`Roles`) & Số lượng (`Cardinality`)*: `User (1)` — `drives` → `Trip (0..*)`; `User (1)` — `books` → `Booking (0..*)`; `Vehicle (1)` — `serves` → `Trip (0..*)`.
   - *Phân biệt Hành động vs. Liên hệ*: Các động từ thao tác một lần (*duyệt chỗ, từ chối, hủy chuyến, đánh giá*) được thiết kế thành **Phương thức**, không nhầm thành liên hệ tĩnh.
   - *Liên hệ có sắp xếp (`{ordered}`)*: Tin nhắn trong `Conversation` sắp xếp theo `sent_at` tăng dần; danh sách chuyến trong `my_trips` sắp xếp ưu tiên `IN_PROGRESS` → `OPEN/FULL` (sắp đi gần nhất) → lịch sử.
   - *Yếu tố hạn định (`Qualifier`)*: Cặp `(trip_id, passenger_id)` hạn định mối quan hệ nhiều thành **duy nhất 1 hội thoại `Conversation`** cho mỗi hành khách trên một chuyến xe; cặp `(booking_id, reviewer_id)` đảm bảo mỗi bên chỉ đánh giá 1 lần trên 1 đặt chỗ.
2. **Quan hệ Kết tập / Hợp thành (`Aggregation / Composition`)**:
   - Thể hiện nguyên tắc *"tổng thể bao gồm các bộ phận"*: `User` sở hữu `Vehicle`; `Trip` bao gồm tập `Booking` (nhúng trực tiếp trong `MyTripOut` và dựng thành sơ đồ ghế `TripSeatMap`); `Conversation` bao gồm tập `Message`. Trong SQLAlchemy ORM, các quan hệ hợp thành chặt khai báo `cascade="all, delete-orphan"`.
3. **Quan hệ Khái quát hóa & Chuyên biệt hóa (`Generalization / Specialization`)**:
   - **Cây lớp Định tuyến (`RoutingProvider`)**: Sử dụng *Yếu tố phân biệt (`Discriminator`)* là `ROUTING_PROVIDER`, *Lớp trừu tượng (`Abstract Class`)* `RoutingProvider(ABC)` không khởi tạo trực tiếp, và 3 *Lớp cụ thể (`Concrete Class`)* `OsrmProvider`, `GoogleRoutesProvider`, `StraightLineProvider`.
   - **Cây lớp DTO bảo mật**: `BaseModel` → `ORM` → `UserPublic` → (`UserContact`, `UserOut`); `TripOut` → (`TripSearchItem`, `MyTripOut`).
4. **Quan hệ Phụ thuộc (`Dependency`) & Nâng cấp (`Refinement`)**:
   - `TripController` và `BookingController` phụ thuộc (`..>`) vào `RoutingService`, `SettingsService`, `ExpiryService`, `NotificationService`, `ConnectionHub`.
   - Quan hệ **Nâng cấp (`Refinement`)** đảm bảo truy vết xuyên suốt từ Biểu đồ lớp phân tích (OOA) xuống Biểu đồ lớp thiết kế chi tiết và mã nguồn Python/SQL Server (OOD/OOP).

### 3.4. Mô hình Động (Dynamic Model)
- **Biểu đồ Trạng thái (`State Diagram`)**: Kiểm soát chặt vòng đời của `Trip` (`OPEN ↔ FULL → IN_PROGRESS → COMPLETED | CANCELLED | EXPIRED`) và `Booking` (`PENDING → CONFIRMED → COMPLETED | NO_SHOW | REJECTED | CANCELLED | EXPIRED`), ngăn mọi chuyển trạng thái bất hợp lệ.
- **Biểu đồ Tuần tự (`Sequence Diagram`)** ([03_sequence_diagrams.puml](file:///f:/PT_UngDung/TaiLieu_BaoCao/Sodo_UML/03_sequence_diagrams.puml)): Trình bày rõ thứ tự gửi thông điệp giữa các đối tượng Biên – Điều khiển – Thực thể cho 2 kịch bản phức tạp nhất (Đặt & Duyệt chỗ chống quá ghế; Bắt đầu chuyến & Đẩy ETA thời gian thực).
- **Biểu đồ Hoạt động (`Activity Diagram`)** ([04_activity_diagrams.puml](file:///f:/PT_UngDung/TaiLieu_BaoCao/Sodo_UML/04_activity_diagrams.puml)): Trực quan hóa luồng rẽ nhánh nghiệp vụ, điều kiện kiểm tra và xử lý ngoại lệ.

### 3.5. Thiết kế Chi tiết (OOD theo Chương 4 Giáo trình ĐH Công nghiệp Hà Nội [1])

#### 3.5.1. Ánh xạ các lớp sang bảng CSDL quan hệ (Data Layer — SQL Server `CarPoolingDB`)
Để giải quyết sự khác biệt giữa thế giới hướng đối tượng và CSDL quan hệ (*Object–Relational Impedance Mismatch*), hệ thống dùng **SQLAlchemy 2.0 ORM** ánh xạ 10 lớp thực thể thành 10 bảng trong SQL Server:
- **9 bảng nghiệp vụ có khóa ngoại liên kết chặt**: `users`, `vehicles`, `trips`, `bookings`, `conversations`, `messages`, `reviews`, `notifications`, `ride_requests` (kèm chỉ mục `ix_trips_status_departure` và `ix_bookings_trip_status` tăng tốc truy vấn).
- **1 bảng cấu hình toàn cục độc lập (`app_settings`)**: Lưu 18 tham số vận hành (`key` – `value`) dùng chung cho toàn hệ thống (hệ số kẹt xe giờ cao điểm, bán kính tìm kiếm, cửa sổ bắt đầu chuyến, hạn hủy sát giờ...). Bảng đứng độc lập không gắn khóa ngoại vào bất kỳ `user_id`/`trip_id` nào vì đây là tham số cấp toàn cục, kết hợp bộ nhớ đệm TTL 20 giây trong `SettingsService` giúp Admin thay đổi quy tắc vận hành theo thời gian thực mà không phải sửa code.

#### 3.5.2. Thiết kế Layout Giao diện & Trải nghiệm người dùng (Presentation Layer — ReactJS)
Toàn bộ tầng giao diện được tổ chức thành **7 màn hình chính** và các thành phần tái sử dụng (`Navbar`, `RouteMap`, `PlaceSearchInput`, `TripSeatMap`, `IosBottomSheet`):
1. **Thanh điều hướng thích ứng (`Navbar.jsx`)**: Desktop dùng thanh ngang cố định trên cùng (chỉ hiển thị mục `Quản trị` khi `user.role === "ADMIN"`); Mobile tự động chuyển sang **Bottom Tab Bar** cân đối, tối ưu thao tác một tay.
2. **Trang Đăng nhập / Đăng ký (`AuthPage.jsx`)**: Bố cục 2 cột chiều cao cố định cân bằng, thanh chuyển đổi `Đăng nhập | Đăng ký` mượt mà và nút quay lại xem chuyến với tư cách Khách vãng lai.
3. **Trang Khám phá & Tìm chuyến (`ExplorePage.jsx`)**: Thanh tìm kiếm 1 hàng có đảo chiều + định vị GPS + chip lọc bán kính/ghế/sắp xếp; lưới 2 cột **Danh sách chuyến (60%) + Bản đồ lộ trình React-Leaflet cố định (40%)**; tab chuyển sang **Khách đang tìm xe**.
4. **Trang Đăng chuyến (`PostTripPage.jsx`)**: Quy trình 3 bước tuần tự (Chọn/Thêm xe → Chọn điểm đi/đến hoặc chạm bản đồ → Giờ khởi hành, số ghế, giá gợi ý) kèm bản đồ xem trước 2–3 tuyến OSRM và chỉ dẫn rẽ tiếng Việt.
5. **Trang Quản lý Chuyến & Đặt chỗ (`BookingsPage.jsx`)**: Chia 2 không gian `Chỗ tôi đặt` (Xanh dương) và `Chuyến tôi đăng` (Vàng cam) với hiệu ứng trượt tab `layoutId`, sơ đồ ghế `TripSeatMap` lồng trực tiếp trong thẻ chuyến, bản đồ theo dõi tiến độ trực tiếp và các hộp thoại thao tác dạng **iOS Bottom Sheet** (`React.createPortal` + thanh kéo Grabber vuốt đóng).
6. **Trang Tin nhắn (`MessagesPage.jsx`)**: Bố cục 2 cột cố định chiều cao màn hình (Danh sách hội thoại bên trái + Khung chat thời gian thực kèm thanh tiến trình 4 chặng và nút gửi nhanh thông báo hành trình bên phải).
7. **Trang Thống kê (`ReportsPage.jsx`), Quản trị (`AdminPage.jsx`) & Hồ sơ (`ProfilePage.jsx`)**: Biểu đồ cột hợp nhất theo Tuần/Tháng/Năm & từng tài xế, bảng khóa/mở tài khoản, bảng tinh chỉnh 18 tham số hệ thống, và trang hồ sơ cho phép chuyển vai trò, đổi Sáng/Tối, đổi mật khẩu và xem lịch sử đánh giá phân trang.

---

## CHƯƠNG 4: HIỆN THỰC HÓA HƯỚNG ĐỐI TƯỢNG (OOP) VÀ PHÂN TÍCH CHI TIẾT CÁC CHỨC NĂNG ĐÃ XÂY DỰNG

### 4.1. Phân tích chuyên sâu 4 Tính chất OOP, 5 Nguyên lý SOLID và 6 Design Patterns trong XeChung

#### 4.1.1. Bốn tính chất cốt lõi của OOP
1. **Đóng gói (`Encapsulation`)**:
   - *Áp dụng tại*: `Vehicle.max_shared_seats`, `Vehicle.validate_seat_capacity()` ([entities.py](file:///f:/PT_UngDung/backend/app/models/entities.py#L67-L73)); `Trip.can_book()`, `Trip.reserve_seats()`, `Trip.release_seats()` ([entities.py](file:///f:/PT_UngDung/backend/app/models/entities.py#L138-L157)); `User.apply_rating()` ([entities.py](file:///f:/PT_UngDung/backend/app/models/entities.py#L39-L48)); `BookingController._enrich_contacts()` ([bookings.py](file:///f:/PT_UngDung/backend/app/services/bookings.py#L61-L90)).
   - *Tại sao dùng*: Bất biến dữ liệu được bảo vệ ngay trong thực thể (không bao giờ âm ghế, không vượt quá sức chứa xe đã trừ chỗ tài xế, không quên đổi trạng thái `OPEN ↔ FULL`), đồng thời giấu tuyệt đối `password_hash` và chỉ mở số điện thoại liên hệ khi đặt chỗ đạt trạng thái `CONFIRMED`/`COMPLETED`.
2. **Kế thừa (`Inheritance`)**:
   - *Áp dụng tại*: Cây DTO `BaseModel → ORM → UserPublic → (UserContact, UserOut)` và `TripOut → (TripSearchItem, MyTripOut)` ([dto.py](file:///f:/PT_UngDung/backend/app/schemas/dto.py)); 10 thực thể kế thừa `Base` ([entities.py](file:///f:/PT_UngDung/backend/app/models/entities.py)); 3 nhà cung cấp bản đồ kế thừa `RoutingProvider(ABC)` ([routing.py](file:///f:/PT_UngDung/backend/app/services/routing.py)).
   - *Tại sao dùng*: Tái sử dụng định nghĩa thuộc tính chung (nguyên lý DRY) và phân tầng mức độ công khai dữ liệu chặt chẽ theo ngữ cảnh bảo mật.
3. **Trừu tượng hóa (`Abstraction`)**:
   - *Áp dụng tại*: Lớp trừu tượng `RoutingProvider(ABC)` với phương thức `@abstractmethod def route(...)`; tầng `apiClient` ([client.js](file:///f:/PT_UngDung/frontend/src/api/client.js)) và `AuthContext` ([AuthContext.jsx](file:///f:/PT_UngDung/frontend/src/context/AuthContext.jsx)) ở Frontend.
   - *Tại sao dùng*: Ẩn toàn bộ chi tiết giao tiếp HTTP/JSON của từng dịch vụ bản đồ, cơ chế đính kèm JWT, cấu hình `same-origin` Reverse Proxy và heartbeat WebSocket khỏi các lớp nghiệp vụ và các trang giao diện.
4. **Đa hình (`Polymorphism`)**:
   - *Áp dụng tại*: `RoutingService.provider()` và `RoutingService.get_routes()` ([routing.py](file:///f:/PT_UngDung/backend/app/services/routing.py#L190-L220)).
   - *Tại sao dùng*: Cùng lời gọi `prov.route(coords, alternatives)`, tại runtime hệ thống thực thi `OsrmProvider`, `GoogleRoutesProvider`, hoặc tự động chuyển sang `StraightLineProvider` khi mất kết nối mạng mà không cần một câu lệnh `if/else` nào trong `TripController`.

#### 4.1.2. Năm nguyên lý SOLID & Sáu Mẫu Thiết kế (Design Patterns)
- **SRP (Đơn trách nhiệm)**: 11 service độc lập trong `backend/app/services/` thay vì gom chung một lớp khổng lồ — mỗi module đảm nhiệm đúng 1 miền nghiệp vụ.
- **OCP (Đóng/Mở) & LSP (Thay thế Liskov)** gắn với **Strategy Pattern**: Hệ thống định tuyến `RoutingProvider` mở rộng thêm nhà cung cấp mới (VietMap, Mapbox) mà không sửa code cũ và mọi lớp con đều trả về đúng hợp đồng `List[RouteResult]`.
- **ISP (Phân tách giao diện)** gắn với **DTO Pattern**: Chia nhỏ các schema vào/ra (`TripCreate`, `TripUpdate`, `TripLiveOut`, `PositionUpdate`, `BookingUpdate`) để mỗi API chỉ phụ thuộc đúng tập dữ liệu cần thiết.
- **DIP (Đảo ngược sự phụ thuộc)**: FastAPI Dependency Injection (`Depends(get_db)`, `Depends(get_current_user)`, `Depends(get_current_admin)`) tách biệt tầng định tuyến khỏi chi tiết khởi tạo phiên CSDL và xác thực.
- **Observer / Publish–Subscribe Pattern**: `ConnectionHub` ([realtime.py](file:///f:/PT_UngDung/backend/app/services/realtime.py)) kết hợp `subscribeRealtime()` ở Frontend đẩy thông báo, tin nhắn, vị trí xe và lệnh khóa tài khoản thời gian thực.
- **State Machine Pattern**: Kiểm soát nghiêm ngặt chuyển trạng thái của `Trip` và `Booking`.
- **Cached Singleton Configuration Pattern**: `SettingsService` + bảng `app_settings` (Cache TTL 20s) và thể hiện `hub = ConnectionHub()` dùng chung toàn ứng dụng.

### 4.2. Phân tích chi tiết 6 chức năng thực tế đã xây dựng trong dự án XeChung

#### 1. Xác thực JWT, Bảo mật phiên đa tab & Phân quyền 3 cấp
- **Cài đặt**: [security.py](file:///f:/PT_UngDung/backend/app/core/security.py), [accounts.py](file:///f:/PT_UngDung/backend/app/services/accounts.py), [App.jsx](file:///f:/PT_UngDung/frontend/src/App.jsx), [client.js](file:///f:/PT_UngDung/frontend/src/api/client.js).
- **Điểm kỹ thuật nổi bật**:
  - Mật khẩu được băm bằng `bcrypt` và xác thực nhất quán cả khi đăng ký, đăng nhập và đổi mật khẩu.
  - Ở Frontend, biến `tabMemoryToken` cô lập JWT theo từng tab trình duyệt, giúp khi mở song song tab Admin và tab User bị khóa, việc tab User bị cưỡng chế đăng xuất không xóa mất phiên làm việc của Admin.
  - Hai chốt chặn `<RequireAuthRoute>` và `<RequireAdminRoute>` kết hợp `get_current_admin` ở Backend đảm bảo trang `/admin` bị ẩn và chặn hoàn toàn với cả khách vãng lai lẫn tài khoản thường.

#### 2. Đăng tin chuyến đi, Định tuyến đường bộ OSRM & Tính ETA giờ cao điểm
- **Cài đặt**: [PostTripPage.jsx](file:///f:/PT_UngDung/frontend/src/pages/PostTripPage.jsx), [trips.py](file:///f:/PT_UngDung/backend/app/services/trips.py), [routing.py](file:///f:/PT_UngDung/backend/app/services/routing.py), [geocoding.py](file:///f:/PT_UngDung/backend/app/services/geocoding.py).
- **Điểm kỹ thuật nổi bật**:
  - Hỗ trợ phương tiện từ 2 đến **33 chỗ** (chia sẻ tối đa **32 ghế khách**, luôn trừ 1 chỗ tài xế).
  - Tích hợp tìm kiếm địa chỉ (Photon), định vị ngược khi chạm bản đồ (Nominatim + bộ nhớ đệm các địa điểm nổi bật tại TP.HCM), tính 2–3 tuyến OSRM kèm chỉ đường tiếng Việt.
  - Tự động nhân hệ số kẹt xe theo khung giờ cao điểm sáng/chiều (`SettingsService.traffic_factor`) để ước tính chính xác `planned_arrival_time` và kiểm tra chống trùng khung giờ giữa các chuyến đang hoạt động của cùng tài xế.
  - Hỗ trợ **Nhân bản chuyến đi** (`POST /api/trips/{id}/clone`) sang nhiều ngày tiếp theo và tự bỏ qua các ngày bị trùng lịch.

#### 3. Tìm kiếm chuyến xe thông minh theo hành lang Polyline & Tin tìm xe
- **Cài đặt**: [ExplorePage.jsx](file:///f:/PT_UngDung/frontend/src/pages/ExplorePage.jsx), [geo.py](file:///f:/PT_UngDung/backend/app/core/geo.py), [trips.py](file:///f:/PT_UngDung/backend/app/services/trips.py#L545-L685).
- **Điểm kỹ thuật nổi bật**:
  - Cài đặt thuật toán hình học trên cầu trái đất (`haversine_km`), giải mã polyline độ chính xác 5 (`decode_polyline`), tìm đỉnh gần nhất (`nearest_vertex`) và đối khớp hành lang (`polyline_match`): hành khách không cần đứng đúng điểm xuất phát của tài xế mà chỉ cần nằm trong bán kính ($1–10$ km) dọc theo tuyến đường và **điểm trả phải nằm sau điểm đón theo chiều di chuyển của xe**.
  - Tìm kiếm văn bản chuẩn hóa tiếng Việt không dấu (`normalize_text`), lọc tự động bỏ qua chuyến đã hết chỗ/quá giờ, kèm chức năng đăng **Tin tìm xe (`RideRequest`)** hai chiều.

#### 4. Quản lý Đặt chỗ, Sơ đồ ghế `TripSeatMap`, Khóa dòng SQL Server & Theo dõi hành trình
- **Cài đặt**: [BookingsPage.jsx](file:///f:/PT_UngDung/frontend/src/pages/BookingsPage.jsx), [bookings.py](file:///f:/PT_UngDung/backend/app/services/bookings.py), [iosMotion.js](file:///f:/PT_UngDung/frontend/src/utils/iosMotion.js).
- **Điểm kỹ thuật nổi bật**:
  - **Chống đặt quá ghế ở mức CSDL**: `BookingController._lock_trip()` thực thi câu lệnh `SELECT id FROM trips WITH (UPDLOCK, ROWLOCK) WHERE id = :tid` ngay trong transaction SQL Server trước khi kiểm tra và trừ ghế.
  - **Trực quan hóa hướng đối tượng**: Mỗi thẻ chuyến xe của tài xế nhúng trực tiếp danh sách hành khách (`bookings`) và **Sơ đồ ghế `TripSeatMap`** phân màu rõ ghế đã nhận (Xanh lá), ghế chờ duyệt (Vàng), ghế trống (Xám nét đứt). Hành khách xem được danh sách bạn đồng hành (`co_passengers`) và đổi điểm đón/trả hoặc số ghế trước khi xe chạy.
  - **Theo dõi hành trình & Mô phỏng di chuyển**: Khi chuyến ở trạng thái `IN_PROGRESS`, tài xế có thể gửi tọa độ GPS thật hoặc bấm **Mô phỏng di chuyển** để biểu diễn trực tiếp chiếc xe trượt dọc tuyến đường trên bản đồ `React-Leaflet`, đồng bộ tiến độ `%` và `ETA` từng giây sang màn hình hành khách.

#### 5. Hệ thống Tin nhắn nội bộ 1–1 & Thông báo hành trình thời gian thực
- **Cài đặt**: [MessagesPage.jsx](file:///f:/PT_UngDung/frontend/src/pages/MessagesPage.jsx), [chat_and_requests.py](file:///f:/PT_UngDung/backend/app/services/chat_and_requests.py), [realtime.py](file:///f:/PT_UngDung/backend/app/services/realtime.py).
- **Điểm kỹ thuật nổi bật**:
  - Mỗi cặp `(Chuyến đi, Hành khách)` có duy nhất 1 hội thoại riêng bảo mật (người ngoài truy cập bị chặn `403 Forbidden`), chống race condition khi hai bên mở hội thoại cùng lúc (`IntegrityError` rollback & trả hội thoại hiện có).
  - Tích hợp **Thanh tiến trình 4 chặng hành trình**, hệ thống **thẻ cảnh báo tự động** (khi đặt chỗ, chuẩn bị khởi hành trong vòng 45 phút, xe khởi hành, đạt $\ge 75\%$ quãng đường, đã đến nơi) và dãy **nút thông báo nhanh 1 chạm** cho cả tài xế lẫn hành khách.
  - Sau khi chuyến kết thúc quá `chat_readonly_days` ngày, hội thoại tự động chuyển chế độ chỉ đọc để lưu lịch sử đối chiếu.

#### 6. Báo cáo Thống kê trực quan & Quản trị hệ thống
- **Cài đặt**: [ReportsPage.jsx](file:///f:/PT_UngDung/frontend/src/pages/ReportsPage.jsx), [AdminPage.jsx](file:///f:/PT_UngDung/frontend/src/pages/AdminPage.jsx), [reports.py](file:///f:/PT_UngDung/backend/app/services/reports.py), [settings_service.py](file:///f:/PT_UngDung/backend/app/services/settings_service.py).
- **Điểm kỹ thuật nổi bật**:
  - Thống kê tài chính chỉ tính trên các chuyến đã hoàn thành (`COMPLETED`) để bảo đảm độ chính xác; hiển thị bằng **Biểu đồ cột hợp nhất (`UnifiedIncomeBarChart`)** theo Tuần / Tháng / Năm, theo từng tài xế và tổng doanh thu toàn ứng dụng; kèm tính toán chi phí tiết kiệm và lượng $\text{CO}_2$ giảm phát thải ước tính.
  - Admin xuất báo cáo CSV có **UTF-8 BOM (`\xef\xbb\xbf`)** mở không lỗi font tiếng Việt trên Excel Windows; khóa tài khoản lập tức gửi tín hiệu WebSocket mã `4003` buộc tài khoản vi phạm đăng xuất tức thì; tinh chỉnh nóng 18 tham số trong bảng `app_settings`.

---

## CHƯƠNG 5: SẢN PHẨM ĐẦU RA, KIỂM THỬ THEO 4 MỨC UML VÀ KIẾN TRÚC TRIỂN KHAI

### 5.1. Sản phẩm đầu ra hoàn chỉnh & Chuẩn hóa mã nguồn
Dự án `F:\PT_UngDung` đã được rà soát, dọn sạch toàn bộ mã nguồn không dùng, thư viện thừa và cache tạm, tổ chức chuẩn kỹ sư phần mềm:
- `backend/`: Mã nguồn FastAPI 3 tầng OOP (`core`, `models`, `schemas`, `services`, `routers`), bộ kiểm thử tự động `tests/test_api.py`, `Dockerfile`, `.dockerignore`, `requirements.txt`.
- `frontend/`: Mã nguồn ReactJS 18 (`api`, `components`, `context`, `pages`, `utils`), cấu hình `nginx.conf`, `Dockerfile`, `.dockerignore`.
- `TaiLieu_BaoCao/`: Tách riêng toàn bộ tài liệu báo cáo, tiểu luận và 4 sơ đồ PlantUML (`Sodo_UML/`).
- Thư mục gốc: `docker-compose.yml`, `start_docker.bat`, `start_app.bat`, `.gitignore`, `.env.example`, `README.md`.

### 5.2. Lý thuyết và Kết quả Kiểm thử theo 4 hình thức gắn với UML
Áp dụng đúng 4 cấp độ kiểm thử gắn với biểu đồ UML được trình bày trong tài liệu [2] (tr. 18, 21):

| Cấp độ kiểm thử | Căn cứ biểu đồ UML | Thực hiện & Kết quả thực tế trong dự án XeChung |
| :--- | :--- | :--- |
| **1. Kiểm thử đơn vị (`Unit Testing`)** | Biểu đồ lớp & đặc tả lớp | Kiểm tra từng phương thức nghiệp vụ (`Vehicle.validate_seat_capacity`, `Trip.reserve_seats`, `SecurityManager` hash/verify, validation Pydantic tọa độ `422`) và phân tích tĩnh `pyflakes app tests` → **0 lỗi, 0 cảnh báo** (`exit 0`). |
| **2. Kiểm thử tích hợp (`Integration Testing`)** | Biểu đồ tuần tự & Biểu đồ thành phần | Chạy `pytest tests/test_api.py -p no:cacheprovider -q` kiểm chứng phối hợp giữa Router ↔ Services ↔ SQL Server ↔ WebSocket Hub → **6/6 kịch bản PASS** (`7.69s`). |
| **3. Kiểm thử hệ thống (`System Testing`)** | Biểu đồ Ca sử dụng (`Use Case Diagram`) | Build sản phẩm Frontend (`npm run build` → **0 lỗi, 2.067 modules**), vận hành đồng bộ 3 container Docker và kiểm tra toàn bộ luồng nghiệp vụ qua cổng `http://localhost:5173` → **độ trễ ~204–222 ms**. |
| **4. Kiểm thử chấp nhận (`Acceptance Testing`)** | Kịch bản người dùng cuối | Thực nghiệm đầy đủ 4 vai trò (Khách vãng lai, Hành khách, Tài xế, Admin) trên cả màn hình máy tính và điện thoại (đặt/sửa/hủy chuyến, mô phỏng di chuyển, chat realtime, khóa/mở tài khoản, ẩn trang `/admin`). |

### 5.3. Kiến trúc Triển khai Docker 1 cổng bảo mật & Hướng mở rộng
- **Cơ chế Reverse Proxy & Cô lập mạng nội bộ ([docker-compose.yml](file:///f:/PT_UngDung/docker-compose.yml), [nginx.conf](file:///f:/PT_UngDung/frontend/nginx.conf))**:
  - Trong triển khai thực tế, việc mở trực tiếp cổng CSDL (`1433`) hay cổng API nội bộ (`8000`) ra ngoài tạo rủi ro tấn công và xung đột cổng cục bộ. Nhóm thiết kế **Nginx Reverse Proxy** lắng nghe duy nhất cổng **`5173`**, chuyển tiếp các đường dẫn `/api/` và `/ws` (có cấu hình nâng cấp giao thức `Upgrade: websocket`) vào mạng nội bộ Docker tới `backend:8000`, còn `backend` kết nối nội bộ tới `sqlserver:1433`.
  - Khi chạy trên một máy mới hoàn toàn (volume CSDL trống), hàm `_ensure_bootstrap_data()` trong [main.py](file:///f:/PT_UngDung/backend/app/main.py) tự động khởi tạo 18 tham số `app_settings` và 1 tài khoản Quản trị viên mặc định (`admin@carpool.vn` / `123456`).
- **Hướng triển khai mở rộng lên môi trường thực tế (Production)**:
  1. Đưa lên máy chủ Cloud (AWS/GCP/Azure) kèm chứng chỉ **HTTPS/WSS** để bật định vị GPS thật liên tục (`navigator.geolocation.watchPosition()`) trên trình duyệt di động.
  2. Tích hợp **Redis Pub/Sub** làm cầu nối cho `ConnectionHub` khi mở rộng chạy nhiều container Backend song song chịu tải lớn.
  3. Phát triển thêm ứng dụng di động (Flutter / React Native) kết nối trực tiếp vào bộ RESTful API và WebSocket của Backend Python hiện có.

---

## CHƯƠNG 6: KẾT QUẢ ĐẠT ĐƯỢC VÀ KẾT LUẬN

### 6.1. Kết quả đạt được
- Dự án **XeChung (Car Pooling – HTTT25)** đã hoàn thành **100%** các chức năng nghiệp vụ và 4 yêu cầu kỹ thuật của đề tài môn học, vận hành ổn định cả ở chế độ **Docker 1 cổng bảo mật (`http://localhost:5173`)** lẫn chế độ **Local Development**.
- Chứng minh rõ giá trị của tư duy **Phát triển Ứng dụng Hướng Đối Tượng**: từ việc xây dựng mô hình trực quan bằng UML (Use Case, Class, Sequence, Activity) theo 5 hướng nhìn, thanh lọc lớp ứng cử viên, áp dụng kiến trúc 3 tầng Jacobson, 4 tính chất OOP, 5 nguyên lý SOLID và 6 Design Patterns để tạo ra hệ thống có tính đóng gói an toàn, khả năng tái sử dụng cao và dễ mở rộng.

### 6.2. Hạn chế và hướng phát triển tiếp theo
- Chưa tích hợp cổng thanh toán điện tử trực tuyến (VNPay/MoMo), hiện ghi nhận xác nhận thanh toán chi phí chia sẻ trực tiếp giữa hai bên.
- Định tuyến mặc định đang dùng OSRM miễn phí kết hợp hệ số giờ cao điểm; có thể kích hoạt `GoogleRoutesProvider` (đã trừu tượng hóa sẵn theo Strategy Pattern) khi triển khai thương mại có khóa API Google Maps.

---

## TÀI LIỆU THAM KHẢO

1. **Vũ Thị Dương, Phùng Đức Hòa, Nguyễn Thị Hương Lan**, *Giáo trình Phân tích Thiết kế Hướng Đối Tượng*, Trường Đại học Công nghiệp Hà Nội, Nhà xuất bản Khoa học và Kỹ thuật.
2. **Tài liệu học phần**, *Phân tích và Thiết kế Hệ thống Thông tin với UML* (Chương 1–5: Tổng quan PTTKHT, UML, Khái quát về UML, Mô hình hóa Use Case, Mô hình đối tượng).
3. Booch, G., Rumbaugh, J., & Jacobson, I. (2005). *The Unified Modeling Language User Guide* (2nd ed.). Addison-Wesley Professional.
4. Gamma, E., Helm, R., Johnson, R., & Vlissides, J. (1994). *Design Patterns: Elements of Reusable Object-Oriented Software*. Addison-Wesley.
5. Martin, R. C. (2017). *Clean Architecture: A Craftsman's Guide to Software Structure and Design*. Prentice Hall.
6. FastAPI, SQLAlchemy 2.0, React 18 & OSRM Official Documentation: https://fastapi.tiangolo.com | https://docs.sqlalchemy.org | https://react.dev | https://project-osrm.org
