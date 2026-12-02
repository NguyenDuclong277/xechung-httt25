# XeChung — Ứng dụng Quản lý Chia sẻ Chuyến xe (Car Pooling - HTTT25)

Ứng dụng web chia sẻ chuyến xe đi chung theo kiến trúc **Hướng Đối Tượng (OOAD)** và **RESTful API + WebSocket thời gian thực**.

## Công nghệ sử dụng
- **Frontend**: React 18, Vite 6, Tailwind CSS v3, Framer Motion, React-Leaflet, Axios.
- **Backend**: Python 3.12, FastAPI, SQLAlchemy 2.0, Pydantic v2, JWT + Bcrypt, WebSocket.
- **Database**: Microsoft SQL Server (`CarPoolingDB`).
- **Triển khai**: Docker Compose + Nginx Reverse Proxy (cô lập hoàn toàn cổng Backend `8000` và SQL Server `1433` trong mạng nội bộ).

## Cấu trúc thư mục
```text
PT_UngDung/
├── backend/              # Máy chủ API Python FastAPI (core, models, schemas, services, routers, tests)
├── frontend/             # Giao diện Web ReactJS + cấu hình Nginx Reverse Proxy
├── TaiLieu_BaoCao/       # Tài liệu đặc tả hướng đối tượng & 4 sơ đồ PlantUML (UC, Class, Sequence, Activity)
├── docker-compose.yml    # Triển khai đồng bộ SQL Server + FastAPI + Nginx (1 cổng duy nhất :5173)
├── start_docker.bat      # Khởi chạy nhanh bằng Docker
└── start_app.bat         # Khởi chạy chế độ phát triển Local (dùng SQL Server Express trên Windows)
```

## Hướng dẫn khởi chạy

### Cách 1: Chạy bằng Docker (Khuyên dùng — 1 cổng duy nhất)
1. Bật **Docker Desktop**.
2. Chạy [start_docker.bat](./start_docker.bat) hoặc gõ:
   ```bash
   docker compose up --build -d
   ```
3. Truy cập ứng dụng tại **`http://localhost:5173`**.
4. Dừng hệ thống:
   ```bash
   docker compose down
   ```

### Cách 2: Chạy chế độ phát triển Local (Windows)
1. Đảm bảo dịch vụ **SQL Server Express (`.\SQLEXPRESS`)** đang chạy.
2. Chạy [start_app.bat](./start_app.bat).
3. Truy cập Frontend tại **`http://localhost:5173`** (Backend API tại `http://127.0.0.1:8000`).

## Kiểm thử tự động
```bash
cd backend
venv\Scripts\python.exe -m pytest tests/test_api.py -p no:cacheprovider -q
```
