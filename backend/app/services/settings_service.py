"""Dịch vụ cấu hình nghiệp vụ (Admin chỉnh được) lưu trong bảng app_settings."""
import time
from typing import Dict

from sqlalchemy.orm import Session

from app.core.config import SETTING_DEFS, to_vn
from app.models.entities import AppSetting

_CACHE: Dict[str, object] = {"at": 0.0, "data": None}
_TTL = 20.0


class SettingsService:
    @staticmethod
    def invalidate() -> None:
        _CACHE["at"] = 0.0
        _CACHE["data"] = None

    @staticmethod
    def all(db: Session) -> Dict[str, float]:
        now = time.time()
        if _CACHE["data"] is not None and now - float(_CACHE["at"]) < _TTL:
            return dict(_CACHE["data"])  # type: ignore[arg-type]
        values = {k: float(v[0]) for k, v in SETTING_DEFS.items()}
        for row in db.query(AppSetting).all():
            if row.key in values:
                try:
                    values[row.key] = float(row.value)
                except ValueError:
                    pass
        _CACHE["data"] = values
        _CACHE["at"] = now
        return dict(values)

    @staticmethod
    def update(db: Session, changes: Dict[str, float]) -> Dict[str, float]:
        for key, value in changes.items():
            if key not in SETTING_DEFS:
                raise ValueError(f"Tham số không tồn tại: {key}")
            _, _, _, lo, hi = SETTING_DEFS[key]
            if not (lo <= float(value) <= hi):
                raise ValueError(f"Giá trị '{key}' phải trong khoảng {lo} - {hi}")
            row = db.get(AppSetting, key)
            if row:
                row.value = str(value)
            else:
                db.add(AppSetting(key=key, value=str(value)))
        db.commit()
        SettingsService.invalidate()
        return SettingsService.all(db)

    @staticmethod
    def describe(db: Session) -> Dict[str, dict]:
        current = SettingsService.all(db)
        return {
            k: {"value": current[k], "default": d[0], "label": d[1], "unit": d[2], "min": d[3], "max": d[4]}
            for k, d in SETTING_DEFS.items()
        }

    @staticmethod
    def traffic_factor(settings: Dict[str, float], when_utc) -> float:
        """Hệ số nhân thời gian di chuyển theo giờ trong ngày (giờ Việt Nam)."""
        local = to_vn(when_utc)
        h = local.hour + local.minute / 60.0
        in_morning = settings["peak_morning_start"] <= h < settings["peak_morning_end"]
        in_evening = settings["peak_evening_start"] <= h < settings["peak_evening_end"]
        return settings["traffic_factor_peak"] if (in_morning or in_evening) else settings["traffic_factor_offpeak"]
