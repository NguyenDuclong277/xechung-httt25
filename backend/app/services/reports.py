"""Báo cáo thống kê Cá nhân & Hệ thống (Admin), tách riêng bảng Tuần / Tháng / Năm, đúng giờ & xuất CSV."""
import csv
import io
from collections import defaultdict
from datetime import date, datetime
from typing import Any, Dict, List, Optional, Tuple

from fastapi import HTTPException
from sqlalchemy.orm import Session, joinedload

from app.core.config import fmt_vn, iso_utc, to_vn, utcnow, vn_day_bounds_utc
from app.models.entities import Booking, Review, Trip, User, Vehicle
from app.services.settings_service import SettingsService


def _parse_range(date_from: Optional[str], date_to: Optional[str]) -> Tuple[Optional[datetime], Optional[datetime]]:
    start_utc = end_utc = None
    if date_from:
        try:
            d1 = datetime.strptime(date_from.strip(), "%Y-%m-%d").date()
            start_utc, _ = vn_day_bounds_utc(d1)
        except ValueError:
            pass
    if date_to:
        try:
            d2 = datetime.strptime(date_to.strip(), "%Y-%m-%d").date()
            _, end_utc = vn_day_bounds_utc(d2)
        except ValueError:
            pass
    return start_utc, end_utc


def _period_key(dt_utc: datetime, granularity: str) -> str:
    local = to_vn(dt_utc)
    if granularity == "year":
        return local.strftime("%Y")
    if granularity == "month":
        return local.strftime("%Y-%m")
    if granularity == "week":
        iso = local.isocalendar()
        return f"{iso.year}-W{iso.week:02d}"
    return local.strftime("%Y-%m-%d")


def _period_label(pkey: str, granularity: str) -> str:
    if granularity == "year":
        return f"Năm {pkey}"
    if granularity == "month":
        parts = pkey.split("-")
        if len(parts) == 2:
            return f"Tháng {int(parts[1]):02d}/{parts[0]}"
        return pkey
    if granularity == "week":
        try:
            yr_str, wk_str = pkey.split("-W")
            yr, wk = int(yr_str), int(wk_str)
            monday = date.fromisocalendar(yr, wk, 1)
            sunday = date.fromisocalendar(yr, wk, 7)
            return f"Tuần {wk:02d}/{yr} ({monday.strftime('%d/%m')} – {sunday.strftime('%d/%m/%Y')})"
        except Exception:
            return pkey
    return pkey


def _period_short_label(pkey: str, granularity: str) -> str:
    if granularity == "year":
        return f"Năm {pkey}"
    if granularity == "month":
        parts = pkey.split("-")
        if len(parts) == 2:
            return f"T{int(parts[1]):02d}/{parts[0]}"
        return pkey
    if granularity == "week":
        try:
            yr_str, wk_str = pkey.split("-W")
            yr, wk = int(yr_str), int(wk_str)
            monday = date.fromisocalendar(yr, wk, 1)
            return f"Tuần {wk:02d} ({monday.strftime('%d/%m')})"
        except Exception:
            return pkey
    return pkey


def _aggregate_by_granularity(
    trips: List[Trip],
    bookings_by_trip: Dict[int, List[Booking]],
    granularity: str,
    tol_min: float,
) -> List[Dict[str, Any]]:
    buckets: Dict[str, Dict[str, Any]] = {}
    for t in trips:
        pkey = _period_key(t.departure_time, granularity)
        if pkey not in buckets:
            buckets[pkey] = {
                "period": pkey,
                "period_label": _period_label(pkey, granularity),
                "short_label": _period_short_label(pkey, granularity),
                "total_trips": 0,
                "completed_trips": 0,
                "cancelled_trips": 0,
                "active_trips": 0,
                "bookings_count": 0,
                "passengers_carried": 0,
                "distance_km": 0.0,
                "cap_finished": 0,
                "filled_finished": 0,
                "on_time_cnt": 0,
                "eta_measured": 0,
                "total_income": 0.0,
                "paid_income": 0.0,
                "unpaid_income": 0.0,
            }
        b = buckets[pkey]
        b["total_trips"] += 1
        t_bookings = bookings_by_trip.get(t.id, [])
        b["bookings_count"] += len(t_bookings)

        if t.status == "COMPLETED":
            b["completed_trips"] += 1
            comp_bs = [bk for bk in t_bookings if bk.status == "COMPLETED"]
            val = sum(bk.total_price for bk in comp_bs)
            paid_val = sum(bk.total_price for bk in comp_bs if bk.is_paid)
            seats_filled = sum(bk.seats_booked for bk in comp_bs)

            b["passengers_carried"] += seats_filled
            b["distance_km"] = round(b["distance_km"] + (t.distance_km or 0.0), 1)
            b["cap_finished"] += t.total_seats
            b["filled_finished"] += seats_filled
            b["total_income"] += val
            b["paid_income"] += paid_val
            b["unpaid_income"] += max(0.0, val - paid_val)

            ref = t.initial_eta_at or t.planned_arrival_time
            if t.arrived_at and ref:
                b["eta_measured"] += 1
                if (t.arrived_at - ref).total_seconds() <= tol_min * 60:
                    b["on_time_cnt"] += 1
        elif t.status == "CANCELLED":
            b["cancelled_trips"] += 1
        elif t.status in ("OPEN", "FULL", "IN_PROGRESS"):
            b["active_trips"] += 1

    rows: List[Dict[str, Any]] = []
    for pkey in sorted(buckets.keys()):
        item = buckets[pkey]
        cap = item.pop("cap_finished")
        filled = item.pop("filled_finished")
        ot = item.pop("on_time_cnt")
        em = item.pop("eta_measured")
        item["occupancy_rate"] = round((filled / cap) * 100, 1) if cap else 0.0
        item["on_time_rate"] = round((ot / em) * 100, 1) if em else None
        # Giữ tương thích với các trường biểu đồ xu hướng
        item["trips"] = item["total_trips"]
        item["completed"] = item["completed_trips"]
        item["bookings"] = item["bookings_count"]
        item["shared_value"] = item["total_income"]
        rows.append(item)
    return rows


class ReportController:
    @staticmethod
    def get_personal(db: Session, user: User, date_from: Optional[str] = None, date_to: Optional[str] = None) -> dict:
        """
        Thống kê cá nhân: Mỗi tài xế / người dùng CHỈ được xem dữ liệu của chính bản thân mình (user.id).
        Tách riêng 3 bảng thống kê theo Từng Tuần, Từng Tháng và Theo Năm.
        """
        settings = SettingsService.all(db)
        fuel_per_km = settings["fuel_cost_per_km"]
        co2_per_km = settings["co2_kg_per_km"]
        tol_min = settings["on_time_tolerance_min"]
        start_utc, end_utc = _parse_range(date_from, date_to)

        tq = db.query(Trip).filter(Trip.driver_id == user.id)
        if start_utc:
            tq = tq.filter(Trip.departure_time >= start_utc)
        if end_utc:
            tq = tq.filter(Trip.departure_time < end_utc)
        driven_trips = tq.all()

        completed_driven = [t for t in driven_trips if t.status == "COMPLETED"]
        completed_ids = {t.id for t in completed_driven}
        driven_ids = [t.id for t in driven_trips]

        driver_bookings: List[Booking] = []
        if driven_ids:
            driver_bookings = (
                db.query(Booking)
                .filter(Booking.trip_id.in_(driven_ids))
                .all()
            )
        bookings_by_trip: Dict[int, List[Booking]] = defaultdict(list)
        for b in driver_bookings:
            bookings_by_trip[b.trip_id].append(b)

        completed_driver_bookings = [
            b for b in driver_bookings if b.trip_id in completed_ids and b.status == "COMPLETED"
        ]
        shared_cost_received = sum(b.total_price for b in completed_driver_bookings)
        paid_cost_received = sum(b.total_price for b in completed_driver_bookings if b.is_paid)
        unpaid_cost_received = max(0.0, shared_cost_received - paid_cost_received)
        passengers_carried = sum(b.seats_booked for b in completed_driver_bookings)

        # Đúng giờ khi làm tài xế (so sánh arrived_at với initial_eta_at hoặc planned_arrival_time)
        on_time_cnt = 0
        eta_measured = 0
        for t in completed_driven:
            ref = t.initial_eta_at or t.planned_arrival_time
            if t.arrived_at and ref:
                eta_measured += 1
                if (t.arrived_at - ref).total_seconds() <= tol_min * 60:
                    on_time_cnt += 1

        # 3 bảng thống kê tách riêng cho Tài xế (chỉ dữ liệu của chính tài xế này): Tuần / Tháng / Năm
        weekly_table = _aggregate_by_granularity(driven_trips, bookings_by_trip, "week", tol_min)
        monthly_table = _aggregate_by_granularity(driven_trips, bookings_by_trip, "month", tol_min)
        yearly_table = _aggregate_by_granularity(driven_trips, bookings_by_trip, "year", tol_min)

        # Vai trò Hành khách (chỉ dữ liệu đặt chỗ của chính người dùng này)
        bq = db.query(Booking).options(joinedload(Booking.trip)).filter(Booking.passenger_id == user.id)
        if start_utc:
            bq = bq.filter(Booking.created_at >= start_utc)
        if end_utc:
            bq = bq.filter(Booking.created_at < end_utc)
        my_bookings = bq.all()

        completed_pax_bookings = [b for b in my_bookings if b.status == "COMPLETED"]
        cancelled_pax = [b for b in my_bookings if b.status == "CANCELLED" and b.cancelled_by == "PASSENGER"]
        late_cancelled = [b for b in cancelled_pax if b.is_late_cancel]

        total_paid = sum(b.total_price for b in completed_pax_bookings)
        self_drive_est = sum((b.trip.distance_km or 0) * fuel_per_km for b in completed_pax_bookings if b.trip)
        cost_saved = max(0.0, round(self_drive_est - total_paid, 0))

        km_driven = sum(t.distance_km for t in completed_driven)
        km_ridden = sum(b.trip.distance_km for b in completed_pax_bookings if b.trip)
        total_km_shared = round(km_driven + km_ridden, 1)
        trip_dist_map = {t.id: (t.distance_km or 0.0) for t in completed_driven}
        co2_saved_kg = round(
            (sum(b.seats_booked * trip_dist_map.get(b.trip_id, 0.0) for b in completed_driver_bookings) + km_ridden) * co2_per_km,
            1,
        )

        return {
            "user_id": user.id,
            "full_name": user.full_name,
            "scope_note": f"Số liệu thu nhập và hành trình riêng của tài xế {user.full_name}.",
            "rating_avg": user.rating_avg,
            "rating_count": user.rating_count,
            "pax_rating_avg": user.pax_rating_avg,
            "pax_rating_count": user.pax_rating_count,
            "assumptions": {
                "fuel_cost_per_km": fuel_per_km,
                "co2_kg_per_km": co2_per_km,
                "note": "Số liệu thu nhập và quãng đường được tổng hợp tự động từ các chuyến xe đã hoàn thành hành trình.",
            },
            "driver_stats": {
                "total_trips_posted": len(driven_trips),
                "completed_trips": len(completed_driven),
                "cancelled_trips": sum(1 for t in driven_trips if t.status == "CANCELLED"),
                "active_trips": sum(1 for t in driven_trips if t.status in ("OPEN", "FULL", "IN_PROGRESS")),
                "passengers_carried": passengers_carried,
                "shared_cost_received": shared_cost_received,
                "paid_cost_received": paid_cost_received,
                "unpaid_cost_received": unpaid_cost_received,
                "km_driven": round(km_driven, 1),
                "on_time_rate": round(on_time_cnt / eta_measured * 100, 1) if eta_measured else None,
            },
            "driver_period_tables": {
                "weekly": weekly_table,
                "monthly": monthly_table,
                "yearly": yearly_table,
            },
            "passenger_stats": {
                "total_bookings": len(my_bookings),
                "completed_rides": len(completed_pax_bookings),
                "cancelled_by_me": len(cancelled_pax),
                "late_cancels": len(late_cancelled),
                "total_paid": total_paid,
                "self_drive_estimated_cost": round(self_drive_est, 0),
                "estimated_cost_saved": cost_saved,
            },
            "environmental_impact": {
                "total_km_shared": total_km_shared,
                "co2_saved_kg": co2_saved_kg,
            },
        }

    @staticmethod
    def get_system(
        db: Session,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
        granularity: str = "week",
        driver_id: Optional[int] = None,
    ) -> dict:
        """
        Thống kê toàn hệ thống (Chỉ dành cho ADMIN):
        - Có quyền xem Tổng thu nhập của toàn ứng dụng.
        - Xem bảng thu nhập của tất cả tài xế, hoặc lọc theo từng tài xế cụ thể.
        - Tách riêng 3 bảng thống kê theo Từng Tuần, Từng Tháng và Theo Năm.
        """
        settings = SettingsService.all(db)
        tol_min = settings["on_time_tolerance_min"]
        co2_per_km = settings["co2_kg_per_km"]
        start_utc, end_utc = _parse_range(date_from, date_to)

        total_users = db.query(User).count()
        total_vehicles = db.query(Vehicle).count()

        # Toàn bộ chuyến trong khoảng thời gian (để tính Tổng thu nhập toàn ứng dụng & bảng xếp hạng tất cả tài xế)
        all_tq = db.query(Trip).options(joinedload(Trip.driver))
        if start_utc:
            all_tq = all_tq.filter(Trip.departure_time >= start_utc)
        if end_utc:
            all_tq = all_tq.filter(Trip.departure_time < end_utc)
        all_trips = all_tq.all()

        all_trip_ids = [t.id for t in all_trips]
        all_bookings: List[Booking] = []
        if all_trip_ids:
            all_bookings = (
                db.query(Booking)
                .options(joinedload(Booking.passenger))
                .filter(Booking.trip_id.in_(all_trip_ids))
                .all()
            )
        all_bookings_by_trip: Dict[int, List[Booking]] = defaultdict(list)
        for b in all_bookings:
            all_bookings_by_trip[b.trip_id].append(b)

        # Tổng thu nhập của TOÀN ỨNG DỤNG và bảng thống kê từng tài xế
        app_total_income = 0.0
        app_paid_income = 0.0
        app_unpaid_income = 0.0
        now_utc = utcnow()
        cur_week_key = _period_key(now_utc, "week")
        cur_month_key = _period_key(now_utc, "month")
        cur_year_key = _period_key(now_utc, "year")
        # KPI "hiện tại" phải phản ánh chu kỳ thực tế, không bị bộ lọc ngày của bảng bên dưới làm về 0.
        current_week_income = 0.0
        current_month_income = 0.0
        current_year_income = 0.0
        cur_trips = db.query(Trip).filter(Trip.status == "COMPLETED").all()
        cur_trip_ids = [t.id for t in cur_trips]
        cur_bookings = (
            db.query(Booking).filter(
                Booking.trip_id.in_(cur_trip_ids), Booking.status == "COMPLETED"
            ).all()
            if cur_trip_ids else []
        )
        cur_income_by_trip: Dict[int, float] = defaultdict(float)
        for bk in cur_bookings:
            cur_income_by_trip[bk.trip_id] += bk.total_price or 0.0
        for t in cur_trips:
            val = cur_income_by_trip[t.id]
            if _period_key(t.departure_time, "week") == cur_week_key:
                current_week_income += val
            if _period_key(t.departure_time, "month") == cur_month_key:
                current_month_income += val
            if _period_key(t.departure_time, "year") == cur_year_key:
                current_year_income += val

        driver_summary_map: Dict[int, Dict[str, Any]] = {}
        # Khởi tạo sẵn tất cả người dùng có đăng ký phương tiện để Admin nhìn thấy đầy đủ đội ngũ tài xế
        drivers_with_vehicles = (
            db.query(User)
            .options(joinedload(User.vehicles))
            .filter(User.vehicles.any())
            .all()
        )
        for du in drivers_with_vehicles:
            driver_summary_map[du.id] = {
                "driver_id": du.id,
                "full_name": du.full_name,
                "email": du.email,
                "phone": du.phone,
                "department": du.department,
                "driver_status": du.driver_status or "AVAILABLE",
                "is_active": du.is_active,
                "vehicles_count": len(du.vehicles or []),
                "vehicles_summary": ", ".join(f"{v.brand} {v.model} ({v.license_plate})" for v in (du.vehicles or [])),
                "rating_avg": du.rating_avg,
                "rating_count": du.rating_count,
                "total_trips": 0,
                "completed_trips": 0,
                "cancelled_trips": 0,
                "active_trips": 0,
                "dispatched_trips": 0,
                "passengers_carried": 0,
                "distance_km": 0.0,
                "total_income": 0.0,
                "paid_income": 0.0,
                "unpaid_income": 0.0,
                "_cap_fin": 0,
                "_fill_fin": 0,
                "_ot_cnt": 0,
                "_eta_cnt": 0,
            }

        for t in all_trips:
            d = t.driver
            if not d:
                continue
            ds = driver_summary_map.setdefault(
                d.id,
                {
                    "driver_id": d.id,
                    "full_name": d.full_name,
                    "email": d.email,
                    "phone": d.phone,
                    "department": d.department,
                    "driver_status": d.driver_status or "AVAILABLE",
                    "is_active": d.is_active,
                    "vehicles_count": 0,
                    "vehicles_summary": "",
                    "rating_avg": d.rating_avg,
                    "rating_count": d.rating_count,
                    "total_trips": 0,
                    "completed_trips": 0,
                    "cancelled_trips": 0,
                    "active_trips": 0,
                    "dispatched_trips": 0,
                    "passengers_carried": 0,
                    "distance_km": 0.0,
                    "total_income": 0.0,
                    "paid_income": 0.0,
                    "unpaid_income": 0.0,
                    "_cap_fin": 0,
                    "_fill_fin": 0,
                    "_ot_cnt": 0,
                    "_eta_cnt": 0,
                },
            )
            ds["total_trips"] += 1
            if t.is_dispatched:
                ds["dispatched_trips"] += 1
            t_bs = all_bookings_by_trip[t.id]
            if t.status == "COMPLETED":
                ds["completed_trips"] += 1
                comp_bs = [bk for bk in t_bs if bk.status == "COMPLETED"]
                val = sum(bk.total_price for bk in comp_bs)
                paid_val = sum(bk.total_price for bk in comp_bs if bk.is_paid)
                seats_filled = sum(bk.seats_booked for bk in comp_bs)

                ds["passengers_carried"] += seats_filled
                ds["distance_km"] = round(ds["distance_km"] + (t.distance_km or 0.0), 1)
                ds["total_income"] += val
                ds["paid_income"] += paid_val
                ds["unpaid_income"] += max(0.0, val - paid_val)
                ds["_cap_fin"] += t.total_seats
                ds["_fill_fin"] += seats_filled

                ref = t.initial_eta_at or t.planned_arrival_time
                if t.arrived_at and ref:
                    ds["_eta_cnt"] += 1
                    if (t.arrived_at - ref).total_seconds() <= tol_min * 60:
                        ds["_ot_cnt"] += 1

                app_total_income += val
                app_paid_income += paid_val
                app_unpaid_income += max(0.0, val - paid_val)

            elif t.status == "CANCELLED":
                ds["cancelled_trips"] += 1
            elif t.status in ("OPEN", "FULL", "IN_PROGRESS"):
                ds["active_trips"] += 1

        for ds in driver_summary_map.values():
            cap_f = ds.pop("_cap_fin", 0)
            fill_f = ds.pop("_fill_fin", 0)
            ot_c = ds.pop("_ot_cnt", 0)
            eta_c = ds.pop("_eta_cnt", 0)
            ds["occupancy_rate"] = round((fill_f / cap_f) * 100, 1) if cap_f else 0.0
            ds["on_time_rate"] = round((ot_c / eta_c) * 100, 1) if eta_c else None
            ds["cancel_rate"] = round((ds["cancelled_trips"] / ds["total_trips"]) * 100, 1) if ds["total_trips"] else 0.0

        driver_income_table = sorted(
            driver_summary_map.values(),
            key=lambda x: (x["total_income"], x["completed_trips"], x["vehicles_count"]),
            reverse=True,
        )

        # Nếu Admin lọc theo 1 tài xế cụ thể (driver_id), các bảng Tuần/Tháng/Năm & biểu đồ bên dưới lọc theo tài xế đó
        if driver_id is not None:
            trips = [t for t in all_trips if t.driver_id == driver_id]
            selected_trip_ids = {t.id for t in trips}
            bookings = [b for b in all_bookings if b.trip_id in selected_trip_ids]
            bookings_by_trip = {tid: all_bookings_by_trip[tid] for tid in selected_trip_ids}
        else:
            trips = all_trips
            bookings = all_bookings
            bookings_by_trip = all_bookings_by_trip

        status_counts = {"OPEN": 0, "FULL": 0, "IN_PROGRESS": 0, "COMPLETED": 0, "CANCELLED": 0, "EXPIRED": 0}
        cap_finished = filled_finished = 0
        on_time = eta_measured = 0
        total_delay_min = 0.0
        total_shared_value = 0.0
        total_paid_value = 0.0
        total_km = 0.0
        total_seat_km = 0.0
        hour_hist = {h: 0 for h in range(24)}

        route_map: Dict[str, Dict[str, Any]] = {}
        driver_cancels: Dict[int, Dict[str, Any]] = {}
        pax_cancels: Dict[int, Dict[str, Any]] = {}

        for t in trips:
            status_counts[t.status] = status_counts.get(t.status, 0) + 1
            hour_hist[to_vn(t.departure_time).hour] += 1

            t_bookings = bookings_by_trip.get(t.id, [])

            if t.status == "COMPLETED":
                comp_bs = [b for b in t_bookings if b.status == "COMPLETED"]
                val = sum(b.total_price for b in comp_bs)
                paid_val = sum(b.total_price for b in comp_bs if b.is_paid)
                seats_filled = sum(b.seats_booked for b in comp_bs)
                total_shared_value += val
                total_paid_value += paid_val
                cap_finished += t.total_seats
                filled_finished += seats_filled
                total_km += t.distance_km
                total_seat_km += t.distance_km * seats_filled

                ref = t.initial_eta_at or t.planned_arrival_time
                if t.arrived_at and ref:
                    eta_measured += 1
                    diff_m = (t.arrived_at - ref).total_seconds() / 60.0
                    total_delay_min += max(0.0, diff_m)
                    if diff_m <= tol_min:
                        on_time += 1

                rkey = f"{t.origin_name.split(',')[0]} → {t.dest_name.split(',')[0]}"
                if rkey not in route_map:
                    route_map[rkey] = {"route": rkey, "trips_count": 0, "seats_filled": 0, "shared_value": 0.0}
                route_map[rkey]["trips_count"] += 1
                route_map[rkey]["seats_filled"] += seats_filled
                route_map[rkey]["shared_value"] += val

            if t.status == "CANCELLED" and t.driver:
                dc = driver_cancels.setdefault(t.driver_id, {"id": t.driver_id, "full_name": t.driver.full_name, "cancelled": 0})
                dc["cancelled"] += 1

        for b in bookings:
            if b.status == "CANCELLED" and b.cancelled_by == "PASSENGER" and b.passenger:
                pc = pax_cancels.setdefault(
                    b.passenger_id,
                    {"id": b.passenger_id, "full_name": b.passenger.full_name, "cancelled": 0, "late_cancels": 0},
                )
                pc["cancelled"] += 1
                if b.is_late_cancel:
                    pc["late_cancels"] += 1

        # 3 bảng thống kê tách riêng: Từng Tuần, Từng Tháng, Từng Năm
        weekly_table = _aggregate_by_granularity(trips, bookings_by_trip, "week", tol_min)
        monthly_table = _aggregate_by_granularity(trips, bookings_by_trip, "month", tol_min)
        yearly_table = _aggregate_by_granularity(trips, bookings_by_trip, "year", tol_min)
        trend_rows = _aggregate_by_granularity(trips, bookings_by_trip, granularity, tol_min)

        confirmed_or_done = sum(1 for b in bookings if b.status in ("CONFIRMED", "COMPLETED"))
        occupancy_rate = round((filled_finished / cap_finished) * 100, 1) if cap_finished else 0.0
        approval_rate = round((confirmed_or_done / len(bookings)) * 100, 1) if bookings else 0.0
        on_time_rate = round((on_time / eta_measured) * 100, 1) if eta_measured else None

        top_drivers = (
            db.query(User).filter(User.role == "USER")
            .order_by(User.rating_avg.desc(), User.rating_count.desc()).limit(5).all()
        )

        completed_app_trips = sum(1 for t in all_trips if t.status == "COMPLETED")

        return {
            "granularity": granularity,
            "selected_driver_id": driver_id,
            "app_income_summary": {
                "total_app_income": app_total_income,
                "total_paid_income": app_paid_income,
                "total_unpaid_income": app_unpaid_income,
                "current_week_income": current_week_income,
                "current_month_income": current_month_income,
                "current_year_income": current_year_income,
                "completed_app_trips": completed_app_trips,
                "active_drivers_count": len(driver_income_table),
                "avg_income_per_trip": round(app_total_income / completed_app_trips, 0) if completed_app_trips else 0.0,
            },
            "overview": {
                "total_users": total_users,
                "total_vehicles": total_vehicles,
                "total_trips": len(trips),
                "completed_trips": status_counts["COMPLETED"],
                "total_bookings": len(bookings),
                "approval_rate": approval_rate,
                "seat_occupancy_rate": occupancy_rate,
                "on_time_rate": on_time_rate,
                "avg_delay_minutes": round(total_delay_min / eta_measured, 1) if eta_measured else 0.0,
                "total_shared_value": total_shared_value,
                "total_paid_value": total_paid_value,
                "total_unpaid_value": max(0.0, total_shared_value - total_paid_value),
                "total_distance_km": round(total_km, 1),
                "total_co2_saved_kg": round(total_seat_km * co2_per_km, 1),
            },
            "period_tables": {
                "weekly": weekly_table,
                "monthly": monthly_table,
                "yearly": yearly_table,
            },
            "driver_income_table": driver_income_table,
            "trend": trend_rows,
            "trip_status_breakdown": [
                {"name": "Đang nhận khách", "code": "OPEN", "value": status_counts["OPEN"]},
                {"name": "Đã đủ chỗ", "code": "FULL", "value": status_counts["FULL"]},
                {"name": "Đang trên đường", "code": "IN_PROGRESS", "value": status_counts["IN_PROGRESS"]},
                {"name": "Đã hoàn thành", "code": "COMPLETED", "value": status_counts["COMPLETED"]},
                {"name": "Đã hủy chuyến", "code": "CANCELLED", "value": status_counts["CANCELLED"]},
                {"name": "Đã qua giờ khởi hành", "code": "EXPIRED", "value": status_counts["EXPIRED"]},
            ],
            "peak_hours": [{"hour": h, "count": hour_hist[h]} for h in range(24)],
            "popular_routes": sorted(route_map.values(), key=lambda x: x["trips_count"], reverse=True)[:8],
            "top_drivers": [
                {
                    "id": d.id, "full_name": d.full_name, "department": d.department,
                    "rating_avg": d.rating_avg, "rating_count": d.rating_count,
                }
                for d in top_drivers
            ],
            "high_cancel_drivers": sorted(driver_cancels.values(), key=lambda x: x["cancelled"], reverse=True)[:5],
            "high_cancel_passengers": sorted(pax_cancels.values(), key=lambda x: x["cancelled"], reverse=True)[:5],
        }

    @staticmethod
    def export_system_csv(db: Session, date_from: Optional[str] = None, date_to: Optional[str] = None) -> str:
        start_utc, end_utc = _parse_range(date_from, date_to)
        q = db.query(Trip).options(joinedload(Trip.driver), joinedload(Trip.vehicle), joinedload(Trip.bookings))
        if start_utc:
            q = q.filter(Trip.departure_time >= start_utc)
        if end_utc:
            q = q.filter(Trip.departure_time < end_utc)
        trips = q.order_by(Trip.departure_time.desc()).all()

        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([
            "Mã chuyến", "Tài xế", "Biển số", "Điểm đi", "Điểm đến", "Giờ khởi hành (VN)",
            "Khoảng cách (km)", "Tổng ghế", "Ghế còn", "Giá mỗi ghế (VNĐ)", "Trạng thái",
            "Số khách hoàn thành", "Chi phí chia sẻ (VNĐ)", "Dự kiến đến (VN)", "Đến thực tế (VN)",
        ])
        for t in trips:
            comp_bs = [b for b in t.bookings if b.status == "COMPLETED"]
            writer.writerow([
                t.id,
                t.driver.full_name if t.driver else "",
                t.vehicle.license_plate if t.vehicle else "",
                t.origin_name,
                t.dest_name,
                fmt_vn(t.departure_time, True),
                t.distance_km,
                t.total_seats,
                t.available_seats,
                int(t.price_per_seat),
                t.status,
                sum(b.seats_booked for b in comp_bs),
                int(sum(b.total_price for b in comp_bs)),
                fmt_vn(t.initial_eta_at or t.planned_arrival_time, True) if (t.initial_eta_at or t.planned_arrival_time) else "",
                fmt_vn(t.arrived_at, True) if t.arrived_at else "",
            ])
        return buf.getvalue()

    @staticmethod
    def get_driver_detail(
        db: Session,
        driver_id: int,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Hồ sơ thống kê chuyên sâu của riêng 1 Tài xế dành cho Admin."""
        driver = (
            db.query(User)
            .options(joinedload(User.vehicles))
            .filter(User.id == driver_id)
            .first()
        )
        if not driver:
            raise HTTPException(404, "Không tìm thấy tài xế")

        settings = SettingsService.all(db)
        co2_per_km = settings["co2_kg_per_km"]
        tol_min = settings["on_time_tolerance_min"]
        start_utc, end_utc = _parse_range(date_from, date_to)

        tq = (
            db.query(Trip)
            .options(
                joinedload(Trip.vehicle),
                joinedload(Trip.bookings).joinedload(Booking.passenger),
            )
            .filter(Trip.driver_id == driver.id)
        )
        if start_utc:
            tq = tq.filter(Trip.departure_time >= start_utc)
        if end_utc:
            tq = tq.filter(Trip.departure_time < end_utc)
        trips = tq.order_by(Trip.departure_time.desc()).all()

        bookings_by_trip: Dict[int, List[Booking]] = {t.id: list(t.bookings or []) for t in trips}

        total_trips = len(trips)
        completed_trips = cancelled_trips = active_trips = dispatched_trips = 0
        passengers_carried = 0
        distance_km = seat_km = 0.0
        total_income = paid_income = 0.0
        cap_fin = fill_fin = ot_cnt = eta_cnt = 0

        trips_detail = []
        for t in trips:
            if t.is_dispatched:
                dispatched_trips += 1
            t_bks = bookings_by_trip.get(t.id, [])
            trip_income = 0.0
            trip_paid = 0.0

            if t.status == "COMPLETED":
                completed_trips += 1
                comp_bs = [b for b in t_bks if b.status == "COMPLETED"]
                trip_income = sum(b.total_price for b in comp_bs)
                trip_paid = sum(b.total_price for b in comp_bs if b.is_paid)
                s_fill = sum(b.seats_booked for b in comp_bs)

                total_income += trip_income
                paid_income += trip_paid
                passengers_carried += s_fill
                distance_km += t.distance_km or 0.0
                seat_km += (t.distance_km or 0.0) * s_fill
                cap_fin += t.total_seats
                fill_fin += s_fill

                ref = t.initial_eta_at or t.planned_arrival_time
                if t.arrived_at and ref:
                    eta_cnt += 1
                    if (t.arrived_at - ref).total_seconds() <= tol_min * 60:
                        ot_cnt += 1
            elif t.status == "CANCELLED":
                cancelled_trips += 1
            elif t.status in ("OPEN", "FULL", "IN_PROGRESS"):
                active_trips += 1
                conf_bs = [b for b in t_bks if b.status == "CONFIRMED"]
                trip_income = sum(b.total_price for b in conf_bs)
                trip_paid = sum(b.total_price for b in conf_bs if b.is_paid)

            b_list = []
            for b in sorted(t_bks, key=lambda x: x.created_at):
                b_list.append({
                    "id": b.id,
                    "passenger_id": b.passenger_id,
                    "passenger_name": b.passenger.full_name if b.passenger else "Hành khách",
                    "passenger_phone": b.passenger.phone if b.passenger else "",
                    "booking_mode": b.booking_mode or "SHARED",
                    "seats_booked": b.seats_booked,
                    "segment_km": b.segment_km if b.segment_km is not None else t.distance_km,
                    "route_start_pct": b.route_start_pct if b.route_start_pct is not None else 0.0,
                    "route_end_pct": b.route_end_pct if b.route_end_pct is not None else 100.0,
                    "pickup_name": b.pickup_name or t.origin_name,
                    "dropoff_name": b.dropoff_name or t.dest_name,
                    "total_price": b.total_price,
                    "status": b.status,
                    "is_paid": b.is_paid,
                    "cancel_reason": b.cancel_reason,
                    "created_at": iso_utc(b.created_at),
                })

            trips_detail.append({
                "id": t.id,
                "origin_name": t.origin_name,
                "dest_name": t.dest_name,
                "departure_time": iso_utc(t.departure_time),
                "arrived_at": iso_utc(t.arrived_at),
                "distance_km": t.distance_km,
                "total_seats": t.total_seats,
                "available_seats": t.available_seats,
                "price_per_seat": t.price_per_seat,
                "status": t.status,
                "is_dispatched": bool(t.is_dispatched),
                "cancel_reason": t.cancel_reason,
                "vehicle_label": f"{t.vehicle.brand} {t.vehicle.model} · {t.vehicle.license_plate}" if t.vehicle else "",
                "trip_income": trip_income,
                "trip_paid": trip_paid,
                "bookings_count": len(b_list),
                "bookings": b_list,
            })

        reviews_q = (
            db.query(Review)
            .options(joinedload(Review.reviewer))
            .filter(Review.reviewee_id == driver.id, Review.reviewer_role == "PASSENGER")
            .order_by(Review.created_at.desc())
            .limit(40)
            .all()
        )
        reviews_out = [
            {
                "id": r.id,
                "trip_id": r.trip_id,
                "booking_id": r.booking_id,
                "rating": r.rating,
                "comment": r.comment,
                "reviewer_name": r.reviewer.full_name if r.reviewer else "Hành khách",
                "created_at": iso_utc(r.created_at),
            }
            for r in reviews_q
        ]

        return {
            "driver": {
                "id": driver.id,
                "full_name": driver.full_name,
                "email": driver.email,
                "phone": driver.phone,
                "department": driver.department,
                "driver_status": driver.driver_status or "AVAILABLE",
                "is_active": driver.is_active,
                "rating_avg": driver.rating_avg,
                "rating_count": driver.rating_count,
                "created_at": iso_utc(driver.created_at),
                "vehicles": [
                    {
                        "id": v.id,
                        "license_plate": v.license_plate,
                        "brand": v.brand,
                        "model": v.model,
                        "color": v.color,
                        "seat_capacity": v.seat_capacity,
                        "max_shared_seats": v.max_shared_seats,
                        "year": v.year,
                        "is_verified": v.is_verified,
                    }
                    for v in (driver.vehicles or [])
                ],
            },
            "kpis": {
                "total_trips": total_trips,
                "completed_trips": completed_trips,
                "active_trips": active_trips,
                "cancelled_trips": cancelled_trips,
                "dispatched_trips": dispatched_trips,
                "passengers_carried": passengers_carried,
                "distance_km": round(distance_km, 1),
                "co2_saved_kg": round(seat_km * co2_per_km, 1),
                "total_income": total_income,
                "paid_income": paid_income,
                "unpaid_income": max(0.0, total_income - paid_income),
                "avg_income_per_trip": round(total_income / completed_trips, 0) if completed_trips else 0.0,
                "occupancy_rate": round((fill_fin / cap_fin) * 100, 1) if cap_fin else 0.0,
                "on_time_rate": round((ot_cnt / eta_cnt) * 100, 1) if eta_cnt else None,
                "cancel_rate": round((cancelled_trips / total_trips) * 100, 1) if total_trips else 0.0,
            },
            "period_tables": {
                "weekly": _aggregate_by_granularity(trips, bookings_by_trip, "week", tol_min),
                "monthly": _aggregate_by_granularity(trips, bookings_by_trip, "month", tol_min),
                "yearly": _aggregate_by_granularity(trips, bookings_by_trip, "year", tol_min),
            },
            "trips": trips_detail,
            "reviews": reviews_out,
        }

    @staticmethod
    def export_driver_csv(
        db: Session,
        driver_id: int,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
    ) -> str:
        detail = ReportController.get_driver_detail(db, driver_id, date_from, date_to)
        drv = detail["driver"]
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([
            "Tài xế", "Số điện thoại", "Mã chuyến", "Nguồn chuyến", "Giờ khởi hành (VN)",
            "Phương tiện", "Tuyến gốc", "Trạng thái chuyến", "Hành khách",
            "Hình thức đặt", "Chặng khách đi", "Số km chặng", "Số chỗ", "Thành tiền (VNĐ)", "Thanh toán",
        ])
        for t in detail["trips"]:
            dep_str = fmt_vn(datetime.fromisoformat(t["departure_time"].replace("Z", "")), True) if t["departure_time"] else ""
            src_label = "Admin điều phối" if t["is_dispatched"] else "Tài xế tự đăng"
            route_root = f"{t['origin_name']} -> {t['dest_name']}"
            if not t["bookings"]:
                writer.writerow([
                    drv["full_name"], drv["phone"], t["id"], src_label, dep_str,
                    t["vehicle_label"], route_root, t["status"], "(Chưa có khách)",
                    "", "", t["distance_km"], 0, 0, "",
                ])
            else:
                for b in t["bookings"]:
                    mode_str = "Bao nguyên chuyến" if b["booking_mode"] == "CHARTER" else "Đi ghép chặng"
                    seg_str = f"{b['pickup_name']} -> {b['dropoff_name']}"
                    paid_str = "Đã thu" if b["is_paid"] else "Chờ thu"
                    writer.writerow([
                        drv["full_name"], drv["phone"], t["id"], src_label, dep_str,
                        t["vehicle_label"], route_root, t["status"], b["passenger_name"],
                        mode_str, seg_str, b["segment_km"], b["seats_booked"], int(b["total_price"]), paid_str,
                    ])
        return buf.getvalue()
