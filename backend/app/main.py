import asyncio
import json
import logging
import os
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.core.config import SETTING_DEFS
from app.core.database import Base, SessionLocal, engine
from app.core.security import SecurityManager
from app.models.entities import (  # import cũng đăng ký toàn bộ 10 model với Base.metadata
    AppSetting,
    Booking,
    Conversation,
    Message,
    Notification,
    Review,
    RideRequest,
    Trip,
    User,
    Vehicle,
)
from app.routers.api import api_router
from app.services.expiry import ExpiryService
from app.services.realtime import hub
from app.services.settings_service import SettingsService

log = logging.getLogger("app")

_INITIAL_DATA_PATH = Path(__file__).resolve().parent / "initial_data.json"
_STATIC_DIR = Path(__file__).resolve().parent.parent / "static"

_IMPORT_ORDER = [
    ("app_settings", AppSetting, False),
    ("users", User, True),
    ("vehicles", Vehicle, True),
    ("trips", Trip, True),
    ("bookings", Booking, True),
    ("conversations", Conversation, True),
    ("messages", Message, True),
    ("reviews", Review, True),
    ("notifications", Notification, True),
    ("ride_requests", RideRequest, True),
]


def _decode_snapshot_row(row: dict) -> dict:
    out = {}
    for k, v in row.items():
        if isinstance(v, dict) and "__dt__" in v:
            out[k] = datetime.fromisoformat(v["__dt__"])
        else:
            out[k] = v
    return out


def _import_initial_snapshot() -> bool:
    """Nạp toàn bộ 10 bảng từ initial_data.json vào CSDL mới (hỗ trợ PostgreSQL, SQL Server, SQLite)."""
    if not _INITIAL_DATA_PATH.is_file():
        return False

    data = json.loads(_INITIAL_DATA_PATH.read_text(encoding="utf-8"))
    dialect = engine.dialect.name

    with engine.begin() as conn:
        for tbl_name, model_cls, has_identity in _IMPORT_ORDER:
            rows = data.get(tbl_name, [])
            if not rows:
                continue
            if has_identity and dialect == "mssql":
                conn.execute(text(f"SET IDENTITY_INSERT [{tbl_name}] ON"))
            try:
                decoded = [_decode_snapshot_row(r) for r in rows]
                conn.execute(model_cls.__table__.insert(), decoded)
            finally:
                if has_identity and dialect == "mssql":
                    conn.execute(text(f"SET IDENTITY_INSERT [{tbl_name}] OFF"))

        # Đồng bộ lại sequence tự tăng trên PostgreSQL để bản ghi tạo mới không bị trùng ID
        if dialect == "postgresql":
            for tbl_name, _, has_identity in _IMPORT_ORDER:
                if has_identity:
                    conn.execute(
                        text(
                            f"SELECT setval(pg_get_serial_sequence('{tbl_name}', 'id'), "
                            f"COALESCE((SELECT MAX(id) FROM {tbl_name}), 1), true)"
                        )
                    )

    log.info("Đã nạp toàn bộ dữ liệu khởi tạo từ initial_data.json thành công (%s).", dialect)
    return True


def _ensure_bootstrap_data() -> None:
    """Khởi tạo dữ liệu khi CSDL hoàn toàn trống (ưu tiên nạp snapshot đầy đủ cho Render/Docker mới)."""
    db = SessionLocal()
    try:
        if db.query(User).count() > 0:
            return
    finally:
        db.close()

    if _import_initial_snapshot():
        SettingsService.invalidate()
        return

    db = SessionLocal()
    try:
        changed = False
        if db.query(AppSetting).count() == 0:
            for k, meta in SETTING_DEFS.items():
                db.add(AppSetting(key=k, value=str(meta[0])))
            changed = True

        if db.query(User).count() == 0:
            admin_email = os.getenv("DEFAULT_ADMIN_EMAIL", "admin@carpool.vn")
            admin_password = os.getenv("DEFAULT_ADMIN_PASSWORD", "123456")
            db.add(
                User(
                    full_name="Nguyễn Quản Trị (Admin)",
                    email=admin_email,
                    phone="0901000111",
                    password_hash=SecurityManager.hash_password(admin_password),
                    role="ADMIN",
                    department="Quản trị hệ thống",
                    rating_avg=5.0,
                    rating_count=0,
                    is_active=True,
                )
            )
            changed = True
            log.info("Đã khởi tạo tài khoản Quản trị viên mặc định (%s) cho CSDL mới.", admin_email)

        if changed:
            db.commit()
            SettingsService.invalidate()
    finally:
        db.close()


async def _expiry_worker():
    while True:
        try:
            await asyncio.sleep(60)
            db = SessionLocal()
            try:
                ExpiryService.sweep(db)
            finally:
                db.close()
        except asyncio.CancelledError:
            break
        except Exception as exc:
            log.warning("Expiry worker lỗi: %s", exc)


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        Base.metadata.create_all(bind=engine)
        _ensure_bootstrap_data()
    except Exception as exc:
        log.warning("Chưa thể kết nối CSDL khi khởi động: %s", exc)
    hub.bind_loop(asyncio.get_running_loop())
    task = asyncio.create_task(_expiry_worker())
    try:
        yield
    finally:
        task.cancel()


app = FastAPI(
    title="Hệ Thống Quản Lý Chia Sẻ Chuyến Xe (Car Pooling - HTTT25)",
    description="RESTful API, JWT Authentication, OSRM Routing/ETA & WebSocket Real-time theo kiến trúc Hướng Đối Tượng.",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.get("/api/health", tags=["Health"])
def api_health_check():
    return {
        "status": "online",
        "version": "2.0.0",
        "project": "Ứng dụng Quản lý Chia sẻ Chuyến xe (Car Pooling) - HTTT25",
    }


if (_STATIC_DIR / "index.html").is_file():
    # Chế độ gộp 1 dịch vụ (triển khai Render): phục vụ trực tiếp ReactJS SPA cùng nguồn với API/WebSocket
    if (_STATIC_DIR / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=str(_STATIC_DIR / "assets")), name="assets")

    @app.get("/", include_in_schema=False)
    def serve_spa_root():
        return FileResponse(str(_STATIC_DIR / "index.html"))

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa_fallback(full_path: str):
        if full_path.startswith("api/") or full_path == "ws":
            raise HTTPException(status_code=404, detail="Not Found")
        candidate = _STATIC_DIR / full_path
        if candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(_STATIC_DIR / "index.html"))
else:
    @app.get("/", tags=["Health"])
    def health_check():
        return {
            "status": "online",
            "version": "2.0.0",
            "project": "Ứng dụng Quản lý Chia sẻ Chuyến xe (Car Pooling) - HTTT25",
        }
