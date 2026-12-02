@echo off
chcp 65001 >nul
echo ============================================================================
echo KHOI DONG UNG DUNG QUAN LY CHIA SE CHUYEN XE (CAR POOLING - HTTT25)
echo Database: Microsoft SQL Server (.\SQLEXPRESS - CarPoolingDB)
echo ============================================================================

echo [1/2] Dang khoi dong Backend Python FastAPI tai http://127.0.0.1:8000 ...
start "CarPooling Backend (FastAPI)" cmd /k "cd /d f:\PT_UngDung\backend && f:\PT_UngDung\backend\venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"

echo [2/2] Dang khoi dong Frontend ReactJS (Vite) tai http://localhost:5173 ...
start "CarPooling Frontend (ReactJS)" cmd /k "cd /d f:\PT_UngDung\frontend && npm.cmd run dev"

echo.
echo He thong da khoi dong!
echo - Giao dien Web (Frontend): http://localhost:5173
echo - Tai lieu Swagger API (Backend): http://127.0.0.1:8000/docs
pause
