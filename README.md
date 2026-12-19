# XeChung — Ứng dụng Chia sẻ Chuyến xe (Car Pooling)

**XeChung** là ứng dụng web kết nối **Tài xế có ghế trống** với **Hành khách đi cùng cung đường**, giúp chia sẻ chi phí di chuyển, tối ưu chỗ ngồi trên mỗi chuyến xe và giảm ùn tắc giao thông.

> **Trải nghiệm trực tiếp (Live Demo):** https://xechung-httt25.onrender.com

---

## 1. Giới thiệu & Tác dụng của hệ thống

Trong thực tế, rất nhiều chuyến xe liên tỉnh hoặc đi làm hằng ngày di chuyển với 2–3 ghế trống, trong khi hành khách lại tốn nhiều chi phí cho xe dịch vụ hoặc phải chờ đợi xe khách bất tiện. **XeChung** giải quyết bài toán này bằng cách:

- **Đối với Hành khách:** Dễ dàng tìm chuyến đi chung cùng lộ trình, chọn điểm đón/trả dọc đường linh hoạt, biết trước giá vé minh bạch và tiết kiệm đáng kể chi phí.
- **Đối với Tài xế:** Tận dụng ghế trống để chia sẻ tiền xăng và phí cầu đường, chủ động duyệt khách, quản lý sơ đồ ghế ngồi và theo dõi doanh thu từng chuyến.
- **Đối với Quản trị viên:** Kiểm duyệt phương tiện, quản lý người dùng, thiết lập bảng giá/phí hệ thống và theo dõi báo cáo thống kê trực quan.

---

## 2. Tính năng chính

1. **Tìm chuyến thông minh & đón dọc đường:** Lọc chuyến theo điểm đi, điểm đến, ngày khởi hành, số ghế trống và xem trực quan lộ trình trên bản đồ; hỗ trợ gõ tìm không dấu tiếng Việt.
2. **Đặt chuyến theo chặng (`SHARED` / `CHARTER`) & Tái sử dụng ghế:** Tính giá động theo đúng số km thực tế của từng đoạn đường (`A → C` khác giá `B → C`), hỗ trợ **Đi ghép theo lộ trình** hoặc **Bao nguyên chuyến riêng**. Khi khách chặng đầu `A → B` xuống xe, ghế tự động giải phóng cho khách chặng sau `B → C`.
3. **Đăng chuyến nhanh trong 3 bước:** Tài xế nhập lộ trình, chọn xe đã đăng ký, hệ thống tự tính khoảng cách, thời gian dự kiến (kèm hệ số giờ cao điểm) và gợi ý giá cước hợp lý.
4. **Quản lý sơ đồ ghế & Theo dõi hành trình trực tiếp:** Giữ chỗ an toàn chống đặt trùng theo từng đoạn đường; cập nhật trạng thái chuyến đi (Chuẩn bị → Đang chạy → Đã đón → Hoàn thành) kèm thời gian dự kiến đến điểm đón (ETA).
5. **Trung tâm Điều phối Tài xế (Admin):** Theo dõi trạng thái tài xế (`Sẵn sàng` / `Đang chạy` / `Tạm nghỉ`), gom 1 hoặc nhiều đơn yêu cầu đặt chuyến (`RideRequest`) để tạo chuyến mới và giao tài xế, ghép đơn vào chuyến đang mở, hoặc **Đổi tài xế** thay thế khi phát sinh sự cố.
6. **Nhắn tin nội bộ 1–1 & Thông báo tức thì:** Hành khách và tài xế trao đổi trực tiếp điểm đón ngay trong ứng dụng mà không lộ số điện thoại trước khi xác nhận; nhận thông báo tự động qua WebSocket.
7. **Đánh giá 2 chiều & Thống kê chi tiết từng tài xế:** Chấm điểm uy tín sau mỗi chuyến; biểu đồ doanh thu Tuần/Tháng/Năm toàn hệ thống, cho phép Admin **xem chi tiết từng tài xế** (phương tiện, 6 chỉ số KPI, lịch sử từng chuyến theo chặng khách ngồi, đánh giá sao) và xuất Excel (CSV UTF-8).
8. **Cấu hình linh hoạt 21 tham số hệ thống:** Admin điều chỉnh trực tiếp bảng giá theo km, phí mở cửa, hệ số bao nguyên chuyến, hệ số giờ cao điểm, bán kính tìm kiếm và thời hạn tự hủy.

---

## 3. Hướng dẫn sử dụng

### A. Dành cho Hành khách
1. **Đăng ký / Đăng nhập:** Tạo tài khoản mới hoặc đăng nhập tại góc trên cùng màn hình.
2. **Tìm chuyến xe:** Tại trang chủ (`Khám phá`), nhập **Điểm đi**, **Điểm đến**, **Ngày đi** và nhấn **Tìm chuyến**.
3. **Xem chi tiết & Đặt chỗ:** Chọn chuyến phù hợp để xem lộ trình trên bản đồ, thông tin tài xế và đánh giá; chọn **Điểm đón/trả**, **Số ghế** rồi bấm **Đặt chỗ**.
4. **Theo dõi & Nhắn tin:** Vào mục **Chuyến của tôi** để theo dõi trạng thái xác nhận, xem giờ xe dự kiến tới và nhắn tin trực tiếp với tài xế tại mục **Tin nhắn**.
5. **Đánh giá:** Sau khi chuyến đi hoàn thành, để lại đánh giá sao và nhận xét cho tài xế.

### B. Dành cho Tài xế
1. **Đăng ký phương tiện:** Vào mục **Hồ sơ / Xe của tôi** để thêm thông tin xe (biển số, dòng xe, số chỗ ngồi).
2. **Đăng chuyến đi:** Chọn **Đăng chuyến**, nhập điểm xuất phát, điểm đến (có thể thêm điểm dừng dọc đường), thời gian khởi hành, số ghế mở bán và giá vé.
3. **Duyệt yêu cầu đặt chỗ:** Vào mục **Quản lý chuyến / Đặt chỗ** để chấp nhận hoặc từ chối yêu cầu của hành khách, xem sơ đồ ghế đã đặt.
4. **Cập nhật hành trình:** Khi bắt đầu chạy, nhấn cập nhật trạng thái chuyến đi để hành khách theo dõi tiến độ theo thời gian thực.

### C. Dành cho Quản trị viên
1. Đăng nhập bằng tài khoản quản trị để mở mục **Quản trị** (`/admin`) và **Báo cáo** (`/reports`).
2. Tại tab **Điều phối Tài xế**: tích chọn 1 hoặc nhiều đơn cùng tuyến để **Gộp & Giao tài xế**, bấm **Ghép vào chuyến đang mở**, hoặc bấm **Đổi tài xế** khi tài xế cũ báo bận.
3. Tại mục **Báo cáo**: xem biểu đồ toàn hệ thống và bấm **Xem chi tiết** từng tài xế để xem xe, 6 chỉ số KPI, lịch sử từng chuyến/chặng khách ngồi, đánh giá và tải báo cáo CSV riêng của tài xế đó.
4. Quản lý tài khoản, duyệt biển số phương tiện và điều chỉnh 21 tham số vận hành (gồm phí mở cửa, đơn giá/km và hệ số bao nguyên chuyến).

### Tài khoản Demo nhanh (Mật khẩu chung: `123456`)

| Vai trò | Email đăng nhập |
| :--- | :--- |
| **Quản trị viên (Admin)** | `admin@carpool.vn` |
| **Tài xế (Đặt theo chặng & Duyệt vé)** | `tuan.tran@carpool.vn` |
| **Tài xế (Chuyến đang chạy GPS/ETA)** | `nam.le@carpool.vn` |
| **Tài xế Liên tỉnh / Điều phối (2 xe)** | `khoa.dang@carpool.vn` |
| **Hành khách** | `mai.hoang@carpool.vn` / `bao.phan@carpool.vn` |

---

## 4. Công nghệ sử dụng

- **Frontend:** React 18, Vite 6, Tailwind CSS v3, Framer Motion, React-Leaflet, Axios.
- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2.0, Pydantic v2, JWT + Bcrypt, WebSocket.
- **Cơ sở dữ liệu:** PostgreSQL (triển khai trên Render) / Microsoft SQL Server (triển khai Docker & Local).
- **Triển khai:** Docker Compose + Nginx Reverse Proxy và Render Blueprint.

---

## 5. Cấu trúc dự án

```text
xechung-httt25/
├── backend/              # Máy chủ API Python FastAPI (core, models, schemas, services, routers, tests)
├── frontend/             # Giao diện Web ReactJS + cấu hình Nginx Reverse Proxy
├── docker-compose.yml    # Chạy đồng bộ toàn hệ thống (Database + Backend + Nginx trên cổng 5173)
├── Dockerfile.render     # Dockerfile đóng gói Full-Stack triển khai trên Render
├── render.yaml           # Cấu hình Render Blueprint (Web Service + PostgreSQL)
├── .env.example          # Mẫu biến môi trường tham khảo
└── README.md             # Giới thiệu và hướng dẫn sử dụng hệ thống
```

---

## 6. Hướng dẫn cài đặt & khởi chạy

### Cách 1: Sử dụng trực tiếp bản Online (Không cần cài đặt)
Truy cập ngay: **https://xechung-httt25.onrender.com**

### Cách 2: Chạy bằng Docker (Khuyên dùng cho máy cá nhân)
1. Cài đặt và mở **Docker Desktop**.
2. Clone dự án và chạy lệnh tại thư mục gốc:
   ```bash
   docker compose up --build -d
   ```
3. Mở trình duyệt tại: **`http://localhost:5173`**
4. Khi muốn dừng hệ thống:
   ```bash
   docker compose down
   ```

### Cách 3: Chạy thủ công môi trường phát triển (Local)
- **Khởi chạy Backend** (yêu cầu Python 3.12+ và cấu hình biến môi trường theo `.env.example`):
  ```bash
  cd backend
  pip install -r requirements.txt
  uvicorn app.main:app --reload --port 8000
  ```
- **Khởi chạy Frontend** (yêu cầu Node.js 18+):
  ```bash
  cd frontend
  npm install
  npm run dev
  ```
- Mở trình duyệt tại **`http://localhost:5173`** (API chạy tại `http://127.0.0.1:8000`).

### Kiểm thử tự động (Backend)
```bash
cd backend
pytest tests/test_api.py -p no:cacheprovider -q
```
