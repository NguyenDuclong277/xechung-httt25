@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo Dang khoi dong ung dung XeChung bang Docker Compose...
docker compose up --build -d

if errorlevel 1 (
    echo.
    echo Khong the khoi dong Docker. Hay kiem tra Docker Desktop da bat chua va thu lai.
    pause
    exit /b 1
)

echo.
echo ============================================================================
echo Ung dung XeChung da san sang (Kien truc bao mat 1 cong duy nhat):
echo - Giao dien Web (Frontend + Reverse Proxy): http://localhost:5173
echo - Backend API & SQL Server duoc co lap an toan trong mang noi bo Docker.
echo - Tai khoan Admin mac dinh (neu CSDL moi): admin@carpool.vn / 123456
echo ============================================================================
echo Lenh dung he thong: docker compose down
pause
