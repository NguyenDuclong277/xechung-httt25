import { useState, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import apiClient, { decodePolyline, formatDateTimeVN, formatDuration, formatTimeVN } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { IOS_SPRING, IOS_BOUNCY_SPRING, IOS_SEAT_TAP, IosBottomSheet } from "../utils/iosMotion";
import RouteMap from "../components/RouteMap";
import PlaceSearchInput from "../components/PlaceSearchInput";
import {
  CheckCircle2, XCircle, Star, MessageSquare, Play, Navigation, Copy, DollarSign,
  UserX, Phone, Edit3, Users, PlusCircle, Map as MapIcon, Armchair, Clock,
} from "lucide-react";

const TRIP_STATUS = {
  IN_PROGRESS: { label: "Đang di chuyển", cls: "bg-blue-600 text-white" },
  OPEN: { label: "Đang nhận khách", cls: "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  FULL: { label: "Đã đủ ghế", cls: "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  COMPLETED: { label: "Đã hoàn thành", cls: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300" },
  CANCELLED: { label: "Đã hủy", cls: "bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300" },
  EXPIRED: { label: "Đã qua giờ", cls: "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400" },
};

const BOOKING_STATUS = {
  PENDING: { label: "Chờ tài xế duyệt", cls: "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  CONFIRMED: { label: "Đã giữ chỗ", cls: "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  COMPLETED: { label: "Hoàn thành", cls: "bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300" },
  REJECTED: { label: "Từ chối", cls: "bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300" },
  CANCELLED: { label: "Đã hủy", cls: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300" },
  EXPIRED: { label: "Hết hạn", cls: "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400" },
  NO_SHOW: { label: "Vắng mặt", cls: "bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300" },
};

function BookingStepper({ status, tripStatus }) {
  if (["REJECTED", "CANCELLED", "EXPIRED", "NO_SHOW"].includes(status)) return null;
  const step = status === "COMPLETED" ? 4 : tripStatus === "IN_PROGRESS" ? 3 : status === "CONFIRMED" ? 2 : 1;
  const labels = ["Gửi yêu cầu", "Đã giữ chỗ", "Đang di chuyển", "Hoàn thành"];
  return (
    <div className="grid grid-cols-4 gap-1.5 my-3">
      {labels.map((lb, idx) => {
        const done = idx + 1 <= step;
        return (
          <div key={lb} className="space-y-1">
            <div className={`h-1.5 rounded-full transition ${done ? "bg-blue-600" : "bg-slate-200 dark:bg-slate-700"}`} />
            <p className={`text-[10px] font-semibold ${done ? "text-blue-600 dark:text-blue-400" : "text-slate-400"}`}>{lb}</p>
          </div>
        );
      })}
    </div>
  );
}

/** Sơ đồ ghế trực quan bên trong một đối tượng Chuyến xe (Trip) */
function TripSeatMap({ trip }) {
  const slots = [];
  const bookings = trip.bookings || [];
  bookings.forEach((b) => {
    if (["CONFIRMED", "COMPLETED"].includes(b.status)) {
      for (let i = 0; i < b.seats_booked; i++) {
        slots.push({ type: "confirmed", name: b.passenger?.full_name || "Khách", paid: b.is_paid });
      }
    }
  });
  bookings.forEach((b) => {
    if (b.status === "PENDING") {
      for (let i = 0; i < b.seats_booked; i++) {
        if (slots.length < trip.total_seats) {
          slots.push({ type: "pending", name: b.passenger?.full_name || "Khách" });
        }
      }
    }
  });
  while (slots.length < trip.total_seats) {
    slots.push({ type: "empty", name: "Ghế trống" });
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
      {slots.slice(0, trip.total_seats).map((sl, idx) => (
        <motion.div
          key={idx}
          whileTap={IOS_SEAT_TAP}
          whileHover={{ y: -2, scale: 1.02 }}
          transition={IOS_BOUNCY_SPRING}
          style={{ willChange: "transform" }}
          className={`px-3 py-2.5 rounded-xl border text-xs flex items-center gap-2 cursor-pointer ios-pressable ${
            sl.type === "confirmed"
              ? "bg-emerald-50/80 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 shadow-sm"
              : sl.type === "pending"
              ? "bg-amber-50/80 dark:bg-amber-500/15 border-amber-200 dark:border-amber-700 text-amber-800 dark:text-amber-200 shadow-sm"
              : "bg-slate-50 dark:bg-slate-800/40 border-dashed border-slate-200 dark:border-slate-700 text-slate-400"
          }`}
        >
          <Armchair className="w-4 h-4 shrink-0" />
          <div className="min-w-0">
            <p className="text-[10px] uppercase font-bold opacity-75">
              Ghế #{idx + 1} {sl.type === "pending" ? "· Chờ duyệt" : sl.paid ? "· Đã thu" : ""}
            </p>
            <p className="font-bold truncate">{sl.name}</p>
          </div>
        </motion.div>
      ))}
    </div>
  );
}

export default function BookingsPage() {
  const { user, activeRole, setActiveRole, refreshProfile, subscribeRealtime, showToast } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const focusTripId = searchParams.get("focus_trip");
  const focusBookingId = searchParams.get("focus_booking");

  const [activeTab, setActiveTab] = useState(
    focusTripId ? "driver" : focusBookingId ? "passenger" : activeRole === "driver" ? "driver" : "passenger"
  );
  const [driverFilter, setDriverFilter] = useState("upcoming"); // upcoming | pending | completed | cancelled
  const [paxFilter, setPaxFilter] = useState("active"); // active | completed | cancelled

  const [myBookings, setMyBookings] = useState([]);
  const [myDrivenTrips, setMyDrivenTrips] = useState([]);
  const [loading, setLoading] = useState(true);

  const [liveMap, setLiveMap] = useState({});
  const [watchingTrip, setWatchingTrip] = useState(null);
  const simTimerRef = useRef(null);
  const [simulatingTripId, setSimulatingTripId] = useState(null);

  // Modals
  const [reasonModal, setReasonModal] = useState(null);
  const [reasonText, setReasonText] = useState("");
  const [reviewModal, setReviewModal] = useState(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("Đúng giờ, thân thiện và phối hợp rất tốt!");
  const [cloneTrip, setCloneTrip] = useState(null);
  const [cloneDays, setCloneDays] = useState(3);

  // Modal Sửa chuyến xe (của Tài xế)
  const [editTripModal, setEditTripModal] = useState(null);
  const [editTripOrigin, setEditTripOrigin] = useState(null);
  const [editTripDest, setEditTripDest] = useState(null);
  const [editTripDeparture, setEditTripDeparture] = useState("");
  const [editTripSeats, setEditTripSeats] = useState(3);
  const [editTripPrice, setEditTripPrice] = useState(35000);
  const [editTripNotes, setEditTripNotes] = useState("");
  const [editTripAuto, setEditTripAuto] = useState(false);

  // Modal Sửa chỗ đã đặt (của Hành khách)
  const [editBookingModal, setEditBookingModal] = useState(null);
  const [editBkMode, setEditBkMode] = useState("SHARED");
  const [editBkSeats, setEditBkSeats] = useState(1);
  const [editBkPickup, setEditBkPickup] = useState(null);
  const [editBkDropoff, setEditBkDropoff] = useState(null);
  const [editBkNote, setEditBkNote] = useState("");
  const [editBkQuote, setEditBkQuote] = useState(null);
  const [togglingDriverStatus, setTogglingDriverStatus] = useState(false);

  useEffect(() => {
    if (!focusTripId && !focusBookingId) {
      setActiveTab(activeRole === "driver" ? "driver" : "passenger");
    }
  }, [activeRole, focusTripId, focusBookingId]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [pRes, tRes] = await Promise.all([
        apiClient.get("/api/bookings/my"),
        apiClient.get("/api/trips/my"),
      ]);
      setMyBookings(pRes.data);
      setMyDrivenTrips(tRes.data);
    } catch {} finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    return () => { if (simTimerRef.current) clearInterval(simTimerRef.current); };
  }, []);

  useEffect(() => {
    return subscribeRealtime((evt) => {
      if (evt.type === "trip_eta_update" && evt.trip_id) {
        setLiveMap((prev) => ({ ...prev, [evt.trip_id]: evt }));
        if (evt.status === "COMPLETED" || evt.status === "CANCELLED") loadAll();
      } else if (evt.type === "notification") {
        loadAll();
      }
    });
  }, [subscribeRealtime]);

  // /api/trips/my không trả last_lat/last_lng: lấy vị trí mới nhất từ /live khi mở xem hành trình
  useEffect(() => {
    if (!watchingTrip?.id) return;
    let cancelled = false;
    apiClient.get(`/api/trips/${watchingTrip.id}/live`)
      .then((res) => {
        if (!cancelled && res.data?.lat != null && res.data?.lng != null) {
          setLiveMap((prev) => ({ ...prev, [watchingTrip.id]: res.data }));
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [watchingTrip?.id]);

  const stopSimulation = () => {
    if (simTimerRef.current) clearInterval(simTimerRef.current);
    simTimerRef.current = null;
    setSimulatingTripId(null);
  };

  const startSimulation = (trip) => {
    stopSimulation();
    const pts = decodePolyline(trip.route_polyline);
    if (pts.length < 2) {
      showToast("Chưa có dữ liệu tuyến đường", "", "error");
      return;
    }
    setWatchingTrip(trip);
    setSimulatingTripId(trip.id);

    const steps = 15;
    let i = 1;
    simTimerRef.current = setInterval(async () => {
      if (i > steps) { stopSimulation(); return; }
      const idx = Math.min(pts.length - 1, Math.floor((i / steps) * (pts.length - 1)));
      const [lat, lng] = pts[idx];
      try {
        const res = await apiClient.post(`/api/trips/${trip.id}/position`, { lat, lng, source: "sim" });
        setLiveMap((prev) => ({ ...prev, [trip.id]: res.data }));
      } catch { stopSimulation(); }
      i += 1;
    }, 1000);
  };

  const openChat = async (tripId, passengerId = null) => {
    try {
      const res = await apiClient.post("/api/conversations", { trip_id: tripId, passenger_id: passengerId });
      navigate(`/messages?conv=${res.data.id}`);
    } catch (err) {
      showToast("Không thể mở trò chuyện", err.response?.data?.detail || "", "error");
    }
  };

  const doApprove = async (bookingId) => {
    try {
      await apiClient.post(`/api/bookings/${bookingId}/approve`);
      showToast("Đã nhận khách vào chuyến!", "Sơ đồ ghế đã được cập nhật.", "success");
      loadAll();
    } catch (err) {
      showToast("Không thể duyệt", err.response?.data?.detail || "", "error");
    }
  };

  const doConfirmReason = async (e) => {
    e.preventDefault();
    if (!reasonModal) return;
    const finalReason =
      reasonText.trim() ||
      (reasonModal.mode === "reject"
        ? "Lộ trình không thuận tiện để đón"
        : reasonModal.mode === "cancel_booking"
        ? "Thay đổi kế hoạch di chuyển"
        : "Tài xế thay đổi lịch trình đột xuất");
    try {
      if (reasonModal.mode === "reject") await apiClient.post(`/api/bookings/${reasonModal.id}/reject`, { reason: finalReason });
      else if (reasonModal.mode === "cancel_booking") await apiClient.post(`/api/bookings/${reasonModal.id}/cancel`, { reason: finalReason });
      else await apiClient.post(`/api/trips/${reasonModal.id}/cancel`, { reason: finalReason });
      setReasonModal(null);
      setReasonText("");
      showToast("Đã cập nhật thành công", "", "success");
      loadAll();
    } catch (err) {
      showToast("Thao tác thất bại", err.response?.data?.detail || "", "error");
    }
  };

  const doStartTrip = async (trip) => {
    try {
      const res = await apiClient.post(`/api/trips/${trip.id}/start`);
      showToast("Chuyến xe đã khởi hành!", `Dự kiến đến nơi lúc ${formatTimeVN(res.data.eta_at)}.`, "success");
      setWatchingTrip(res.data);
      loadAll();
    } catch (err) {
      showToast("Chưa thể bắt đầu", err.response?.data?.detail || "", "error");
    }
  };

  const doCompleteTrip = async (tripId) => {
    stopSimulation();
    try {
      await apiClient.post(`/api/trips/${tripId}/complete`);
      showToast("Chuyến đi đã hoàn thành!", "Bạn có thể đánh giá hành khách ngay trong chuyến.", "success");
      loadAll();
    } catch (err) {
      showToast("Chưa thể hoàn thành", err.response?.data?.detail || "", "error");
    }
  };

  const doMarkPaid = async (id) => {
    try { await apiClient.post(`/api/bookings/${id}/paid`); showToast("Đã xác nhận thu tiền", "", "success"); loadAll(); }
    catch (err) { showToast("Lỗi", err.response?.data?.detail || "", "error"); }
  };

  const doNoShow = async (id) => {
    try { await apiClient.post(`/api/bookings/${id}/no-show`); loadAll(); }
    catch (err) { showToast("Lỗi", err.response?.data?.detail || "", "error"); }
  };

  const doSubmitReview = async (e) => {
    e.preventDefault();
    if (!reviewModal) return;
    try {
      await apiClient.post("/api/reviews", { booking_id: reviewModal.booking.id, rating: Number(rating), comment });
      showToast("Đã gửi đánh giá!", "", "success");
      setReviewModal(null);
      loadAll();
      refreshProfile();
    } catch (err) {
      showToast("Chưa gửi được đánh giá", err.response?.data?.detail || "", "error");
    }
  };

  const doCloneTrip = async (e) => {
    e.preventDefault();
    if (!cloneTrip) return;
    const base = new Date(cloneTrip.departure_time).getTime();
    const times = Array.from({ length: Number(cloneDays) }, (_, i) => new Date(base + (i + 1) * 86400000).toISOString());
    try {
      const res = await apiClient.post(`/api/trips/${cloneTrip.id}/clone`, { departure_times: times });
      showToast(`Đã nhân bản ${res.data.created.length} chuyến mới`, "", "success");
      setCloneTrip(null);
      loadAll();
    } catch (err) {
      showToast("Không thể nhân bản", err.response?.data?.detail || "", "error");
    }
  };

  const toLocalDateTimeInput = (isoStr) => {
    if (!isoStr) return "";
    const d = new Date(isoStr);
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  };

  const openEditTrip = (trip) => {
    setEditTripModal(trip);
    setEditTripOrigin({ label: trip.origin_name, lat: trip.origin_lat, lng: trip.origin_lng });
    setEditTripDest({ label: trip.dest_name, lat: trip.dest_lat, lng: trip.dest_lng });
    setEditTripDeparture(toLocalDateTimeInput(trip.departure_time));
    setEditTripSeats(trip.total_seats);
    setEditTripPrice(trip.price_per_seat);
    setEditTripNotes(trip.notes || "");
    setEditTripAuto(trip.auto_accept);
  };

  const doSaveEditTrip = async (e) => {
    e.preventDefault();
    if (!editTripModal) return;
    const hasConfirmedPassengers = (editTripModal.confirmed_count || 0) > 0;
    const payload = {
      total_seats: Number(editTripSeats),
      price_per_seat: Number(editTripPrice),
      notes: editTripNotes,
      auto_accept: editTripAuto,
    };
    if (!hasConfirmedPassengers) {
      if (editTripOrigin?.label && editTripOrigin.label !== editTripModal.origin_name) {
        payload.origin_name = editTripOrigin.label;
        if (editTripOrigin.lat != null) payload.origin_lat = editTripOrigin.lat;
        if (editTripOrigin.lng != null) payload.origin_lng = editTripOrigin.lng;
      }
      if (editTripDest?.label && editTripDest.label !== editTripModal.dest_name) {
        payload.dest_name = editTripDest.label;
        if (editTripDest.lat != null) payload.dest_lat = editTripDest.lat;
        if (editTripDest.lng != null) payload.dest_lng = editTripDest.lng;
      }
      if (editTripDeparture && editTripDeparture !== toLocalDateTimeInput(editTripModal.departure_time)) {
        payload.departure_time = new Date(editTripDeparture).toISOString();
      }
    }
    try {
      await apiClient.put(`/api/trips/${editTripModal.id}`, payload);
      showToast("Đã cập nhật thông tin chuyến xe", "", "success");
      setEditTripModal(null);
      loadAll();
    } catch (err) {
      showToast("Không thể sửa chuyến", err.response?.data?.detail || "", "error");
    }
  };

  const openEditBooking = (b) => {
    setEditBookingModal(b);
    setEditBkMode(b.booking_mode || "SHARED");
    setEditBkSeats(b.seats_booked);
    setEditBkPickup({
      label: b.pickup_name || b.trip?.origin_name || "",
      lat: b.pickup_lat ?? b.trip?.origin_lat,
      lng: b.pickup_lng ?? b.trip?.origin_lng,
    });
    setEditBkDropoff({
      label: b.dropoff_name || b.trip?.dest_name || "",
      lat: b.dropoff_lat ?? b.trip?.dest_lat,
      lng: b.dropoff_lng ?? b.trip?.dest_lng,
    });
    setEditBkNote(b.pickup_note || "");
  };

  useEffect(() => {
    if (!editBookingModal?.trip_id) {
      setEditBkQuote(null);
      return;
    }
    let cancelled = false;
    apiClient
      .post("/api/bookings/quote", {
        trip_id: editBookingModal.trip_id,
        seats_booked: Number(editBkSeats) || 1,
        booking_mode: editBkMode,
        pickup_lat: editBkPickup?.lat ?? editBookingModal.trip?.origin_lat,
        pickup_lng: editBkPickup?.lng ?? editBookingModal.trip?.origin_lng,
        dropoff_lat: editBkDropoff?.lat ?? editBookingModal.trip?.dest_lat,
        dropoff_lng: editBkDropoff?.lng ?? editBookingModal.trip?.dest_lng,
      })
      .then((res) => {
        if (!cancelled) setEditBkQuote(res.data);
      })
      .catch(() => {
        if (!cancelled) setEditBkQuote(null);
      });
    return () => {
      cancelled = true;
    };
  }, [
    editBookingModal?.id,
    editBkMode,
    editBkSeats,
    editBkPickup?.lat,
    editBkPickup?.lng,
    editBkDropoff?.lat,
    editBkDropoff?.lng,
  ]);

  const toggleMyDriverStatus = async () => {
    if (!user) return;
    setTogglingDriverStatus(true);
    const nextStatus = user.driver_status === "BUSY" ? "AVAILABLE" : "BUSY";
    try {
      await apiClient.put("/api/auth/driver-status", { driver_status: nextStatus });
      await refreshProfile();
      showToast(
        nextStatus === "AVAILABLE" ? "Đã bật Sẵn sàng nhận điều phối" : "Đã chuyển sang Tạm nghỉ nhận điều phối",
        nextStatus === "AVAILABLE"
          ? "Quản trị viên có thể điều phối giao chuyến mới cho bạn."
          : "Bạn tạm ngừng nhận các chuyến điều phối mới từ Quản trị viên.",
        "success"
      );
    } catch (err) {
      showToast("Không thể đổi trạng thái", err.response?.data?.detail || "", "error");
    } finally {
      setTogglingDriverStatus(false);
    }
  };

  const doSaveEditBooking = async (e) => {
    e.preventDefault();
    if (!editBookingModal) return;
    try {
      const payload = {
        booking_mode: editBkMode,
        seats_booked: Number(editBkSeats),
        pickup_name: editBkPickup?.label || editBookingModal.pickup_name || editBookingModal.trip?.origin_name,
        dropoff_name: editBkDropoff?.label || editBookingModal.dropoff_name || editBookingModal.trip?.dest_name,
        pickup_note: editBkNote,
      };
      if (editBkPickup?.lat != null && editBkPickup?.lng != null) {
        payload.pickup_lat = editBkPickup.lat;
        payload.pickup_lng = editBkPickup.lng;
      }
      if (editBkDropoff?.lat != null && editBkDropoff?.lng != null) {
        payload.dropoff_lat = editBkDropoff.lat;
        payload.dropoff_lng = editBkDropoff.lng;
      }
      await apiClient.put(`/api/bookings/${editBookingModal.id}`, payload);
      showToast("Đã cập nhật thông tin chỗ đặt", "", "success");
      setEditBookingModal(null);
      loadAll();
    } catch (err) {
      showToast("Không thể cập nhật chỗ đặt", err.response?.data?.detail || "", "error");
    }
  };

  // Thống kê nhanh số lượng theo bộ lọc
  const totalPendingRequests = myDrivenTrips.reduce((acc, t) => acc + (t.pending_count || 0), 0);
  const upcomingDriven = myDrivenTrips.filter((t) => ["IN_PROGRESS", "OPEN", "FULL"].includes(t.status));
  const pendingDriven = myDrivenTrips.filter((t) => (t.pending_count || 0) > 0 && ["OPEN", "FULL"].includes(t.status));
  const completedDriven = myDrivenTrips.filter((t) => t.status === "COMPLETED");
  const cancelledDriven = myDrivenTrips.filter((t) => ["CANCELLED", "EXPIRED"].includes(t.status));

  const displayedDrivenTrips =
    driverFilter === "pending"
      ? pendingDriven
      : driverFilter === "completed"
      ? completedDriven
      : driverFilter === "cancelled"
      ? cancelledDriven
      : upcomingDriven;

  const activePaxBookings = myBookings.filter(
    (b) => ["PENDING", "CONFIRMED"].includes(b.status) && b.trip && ["OPEN", "FULL", "IN_PROGRESS"].includes(b.trip.status)
  );
  const completedPaxBookings = myBookings.filter((b) => b.status === "COMPLETED" || b.trip?.status === "COMPLETED");
  const cancelledPaxBookings = myBookings.filter(
    (b) => ["REJECTED", "CANCELLED", "EXPIRED", "NO_SHOW"].includes(b.status) || ["CANCELLED", "EXPIRED"].includes(b.trip?.status)
  );

  const displayedPaxBookings =
    paxFilter === "completed"
      ? completedPaxBookings
      : paxFilter === "cancelled"
      ? cancelledPaxBookings
      : activePaxBookings;

  const runningTrip =
    myDrivenTrips.find((t) => t.status === "IN_PROGRESS") ||
    myBookings.find((b) => b.status === "CONFIRMED" && b.trip?.status === "IN_PROGRESS")?.trip;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      {/* Banner chuyến đang di chuyển */}
      {runningTrip && !watchingTrip && (
        <div className="bg-gradient-to-r from-blue-600 to-teal-600 text-white rounded-2xl p-4 sm:p-5 shadow-md flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-blue-100">Chuyến xe đang di chuyển</p>
            <p className="text-sm sm:text-base font-extrabold mt-0.5">
              {runningTrip.origin_name.split(",")[0]} → {runningTrip.dest_name.split(",")[0]}
            </p>
            <p className="text-xs text-blue-100 mt-0.5">
              Dự kiến đến lúc <strong>{formatTimeVN(liveMap[runningTrip.id]?.eta_at || runningTrip.eta_at || runningTrip.planned_arrival_time)}</strong>
            </p>
          </div>
          <button
            type="button" onClick={() => setWatchingTrip(runningTrip)}
            className="px-5 py-3 rounded-xl bg-white text-blue-700 font-bold text-xs shadow-sm hover:bg-blue-50"
          >
            Mở bản đồ hành trình
          </button>
        </div>
      )}

      {/* Bản đồ theo dõi trực tiếp */}
      {watchingTrip && (
        <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-4 shadow-sm border border-blue-200 dark:border-blue-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Bản đồ hành trình: {watchingTrip.origin_name.split(",")[0]} → {watchingTrip.dest_name.split(",")[0]}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Tiến độ: <strong>{liveMap[watchingTrip.id]?.progress_pct ?? watchingTrip.progress_pct ?? 0}%</strong> · Dự kiến đến:{" "}
                <strong className="text-blue-600 dark:text-blue-400">
                  {formatTimeVN(liveMap[watchingTrip.id]?.eta_at || watchingTrip.eta_at || watchingTrip.planned_arrival_time)}
                </strong>
                {liveMap[watchingTrip.id]?.remaining_duration_sec != null && ` (còn ~${formatDuration(liveMap[watchingTrip.id].remaining_duration_sec)})`}
              </p>
            </div>
            <div className="flex gap-2">
              {simulatingTripId === watchingTrip.id && (
                <button onClick={stopSimulation} className="px-3.5 py-2 rounded-xl bg-amber-100 text-amber-800 text-xs font-bold">
                  Dừng mô phỏng
                </button>
              )}
              <button onClick={() => setWatchingTrip(null)} className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold">
                Đóng bản đồ
              </button>
            </div>
          </div>
          <RouteMap
            selectedTrip={watchingTrip}
            livePosition={liveMap[watchingTrip.id] || null}
            height="320px"
          />
        </div>
      )}

      {/* Thanh tiêu đề & Chuyển đổi 2 không gian quản lý rõ ràng */}
      <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-5 shadow-sm border border-slate-100 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
            {activeTab === "driver" ? "Quản lý chuyến xe đã đăng (Tài xế)" : "Quản lý chỗ đã đặt (Hành khách)"}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {activeTab === "driver"
              ? "Các chuyến xe được sắp xếp theo thứ tự thời gian thực hiện gần nhất kèm sơ đồ ghế và danh sách hành khách bên trong từng chuyến"
              : "Theo dõi trạng thái chỗ ngồi, thời gian xe tới điểm đón, bạn đồng hành cùng chuyến và chỉnh sửa điểm đón khi cần"}
          </p>
        </div>

        <div className="w-full sm:w-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="grid grid-cols-2 sm:flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-bold">
            <button
              type="button"
              onClick={() => { setActiveTab("passenger"); setActiveRole("passenger"); }}
              className="relative px-3 sm:px-4 py-2 rounded-lg transition text-center"
            >
              {activeTab === "passenger" && (
                <motion.div
                  layoutId="bookings-workspace-pill"
                  transition={IOS_SPRING}
                  className="absolute inset-0 rounded-lg bg-blue-600 shadow-sm"
                />
              )}
              <span
                className={`relative z-10 ${
                  activeTab === "passenger" ? "text-white" : "text-slate-600 dark:text-slate-300"
                }`}
              >
                Chỗ tôi đặt ({activePaxBookings.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => { setActiveTab("driver"); setActiveRole("driver"); }}
              className="relative px-3 sm:px-4 py-2 rounded-lg transition flex items-center justify-center gap-1.5"
            >
              {activeTab === "driver" && (
                <motion.div
                  layoutId="bookings-workspace-pill"
                  transition={IOS_SPRING}
                  className="absolute inset-0 rounded-lg bg-amber-500 shadow-sm"
                />
              )}
              <span
                className={`relative z-10 flex items-center gap-1.5 ${
                  activeTab === "driver" ? "text-white" : "text-slate-600 dark:text-slate-300"
                }`}
              >
                <span>Chuyến tôi đăng ({upcomingDriven.length})</span>
                {totalPendingRequests > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-rose-600 text-white">
                    {totalPendingRequests}
                  </span>
                )}
              </span>
            </button>
          </div>

          {activeTab === "driver" && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={togglingDriverStatus}
                onClick={toggleMyDriverStatus}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold border transition ${
                  user?.driver_status === "BUSY"
                    ? "bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300"
                    : "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300"
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    user?.driver_status === "BUSY" ? "bg-slate-400" : "bg-emerald-500"
                  }`}
                />
                {user?.driver_status === "BUSY" ? "Tạm nghỉ điều phối" : "Sẵn sàng nhận điều phối"}
              </button>
              <button
                type="button" onClick={() => navigate("/post-trip")}
                className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-sm"
              >
                <PlusCircle className="w-4 h-4" /> Đăng chuyến mới
              </button>
            </div>
          )}
        </div>
      </div>

      {loading ? (
        <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-8 text-center text-sm text-slate-400">
          Đang tải danh sách...
        </div>
      ) : activeTab === "driver" ? (
        /* ==================== KHÔNG GIAN 1: TÀI XẾ QUẢN LÝ CHUYẾN XE ĐÃ ĐĂNG ==================== */
        <div className="space-y-4">
          {/* Bộ lọc theo trạng thái thời gian thực hiện (Trượt tab layoutId chuẩn iOS) */}
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            {[
              { k: "upcoming", label: `Sắp thực hiện & Đang chạy (${upcomingDriven.length})` },
              {
                k: "pending",
                label: `Có khách chờ duyệt (${pendingDriven.length})`,
                badge: totalPendingRequests > 0 ? totalPendingRequests : null,
              },
              { k: "completed", label: `Đã hoàn thành (${completedDriven.length})` },
              { k: "cancelled", label: `Đã hủy / Quá giờ (${cancelledDriven.length})` },
            ].map((tb) => {
              const active = driverFilter === tb.k;
              return (
                <button
                  key={tb.k}
                  type="button"
                  onClick={() => setDriverFilter(tb.k)}
                  className={`relative px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 ${
                    active
                      ? "text-white"
                      : "bg-white dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="driver-filter-pill"
                      transition={IOS_SPRING}
                      className="absolute inset-0 rounded-xl bg-amber-500 shadow-sm"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <span>{tb.label}</span>
                    {tb.badge && (
                      <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px]">
                        {tb.badge}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          {displayedDrivenTrips.length === 0 ? (
            <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-10 text-center space-y-3 shadow-sm">
              <p className="text-sm font-bold text-slate-800 dark:text-white">Không có chuyến xe nào trong mục này</p>
              <button onClick={() => navigate("/post-trip")} className="px-5 py-2.5 rounded-xl bg-amber-500 text-white text-xs font-bold">
                Đăng chuyến xe mới
              </button>
            </div>
          ) : (
            displayedDrivenTrips.map((trip, idx) => {
              const live = liveMap[trip.id];
              const curStatus = live?.status || trip.status;
              const badge = TRIP_STATUS[curStatus] || TRIP_STATUS.OPEN;
              const activeBookings = (trip.bookings || []).filter((b) => ["PENDING", "CONFIRMED", "COMPLETED", "NO_SHOW"].includes(b.status));
              const cancelledBookings = (trip.bookings || []).filter((b) => ["REJECTED", "CANCELLED", "EXPIRED"].includes(b.status));
              const filledSeats = trip.total_seats - trip.available_seats;
              const eta = live?.eta_at || trip.eta_at || trip.planned_arrival_time;

              return (
                <div
                  key={trip.id}
                  className={`bg-white dark:bg-[#1E293B] rounded-3xl p-5 sm:p-6 shadow-sm border transition ${
                    String(focusTripId) === String(trip.id)
                      ? "border-amber-500 ring-2 ring-amber-500/20"
                      : "border-slate-100 dark:border-slate-700/70"
                  }`}
                >
                  {/* 1. Đầu thẻ Chuyến xe: Thứ tự thời gian + Timeline + Trạng thái + Giá */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-700/60">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {driverFilter === "upcoming" && (
                        <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 text-xs font-extrabold">
                          #{idx + 1} · {formatDateTimeVN(trip.departure_time)}
                        </span>
                      )}
                      {driverFilter !== "upcoming" && (
                        <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                          {formatDateTimeVN(trip.departure_time)}
                        </span>
                      )}
                      <span className={`text-xs font-bold px-3 py-1 rounded-full ${badge.cls}`}>{badge.label}</span>
                      {trip.is_dispatched && (
                        <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300">
                          Admin điều phối
                        </span>
                      )}
                      <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-blue-500" />
                        {trip.distance_km} km · ~{formatDuration(trip.est_duration_sec)} · Dự kiến đến <strong>{formatTimeVN(eta)}</strong>
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <span className="text-base font-extrabold text-amber-600 dark:text-amber-400">
                          {trip.price_per_seat.toLocaleString("vi-VN")}đ
                        </span>
                        <span className="text-xs text-slate-400"> / ghế</span>
                      </div>
                    </div>
                  </div>

                  {/* 2. Lộ trình & Thao tác điều khiển đối tượng Trip */}
                  <div className="mt-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1.5 border-l-2 border-dashed border-amber-400 ml-1.5 pl-4">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">Đi: {trip.origin_name}</p>
                      <p className="text-sm font-bold text-slate-700 dark:text-slate-200">Đến: {trip.dest_name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Xe: {trip.vehicle?.brand} {trip.vehicle?.model} ({trip.vehicle?.license_plate}) ·{" "}
                        {trip.auto_accept ? "Tự động nhận khách" : "Duyệt khách thủ công"}
                      </p>
                    </div>

                    {/* Nút thao tác lên Chuyến xe */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button" onClick={() => setWatchingTrip(trip)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-semibold"
                      >
                        <MapIcon className="w-4 h-4 text-blue-600" /> Bản đồ
                      </button>

                      {(curStatus === "OPEN" || curStatus === "FULL") && (
                        <>
                          <button
                            type="button" onClick={() => openEditTrip(trip)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-semibold"
                          >
                            <Edit3 className="w-4 h-4" /> Sửa chuyến
                          </button>
                          <button
                            type="button" onClick={() => setCloneTrip(trip)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-semibold"
                          >
                            <Copy className="w-4 h-4" /> Nhân bản
                          </button>
                          <button
                            type="button" onClick={() => doStartTrip(trip)}
                            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-sm"
                          >
                            <Play className="w-4 h-4" /> Bắt đầu chuyến
                          </button>
                          <button
                            type="button"
                            onClick={() => { setReasonModal({ mode: "cancel_trip", id: trip.id, title: "Hủy chuyến xe" }); setReasonText(""); }}
                            className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 text-xs font-semibold"
                          >
                            Hủy chuyến
                          </button>
                        </>
                      )}

                      {curStatus === "IN_PROGRESS" && (
                        <>
                          <button
                            type="button" onClick={() => startSimulation(trip)} disabled={simulatingTripId === trip.id}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold disabled:opacity-50"
                          >
                            <Navigation className="w-4 h-4" />
                            {simulatingTripId === trip.id ? "Đang chạy thử..." : "Mô phỏng di chuyển"}
                          </button>
                          <button
                            type="button" onClick={() => doCompleteTrip(trip.id)}
                            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm"
                          >
                            Hoàn thành chuyến
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* 3. Sơ đồ ghế ngồi của chuyến xe */}
                  <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-700/60">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-amber-500" />
                        Sơ đồ ghế & Hành khách trong chuyến ({filledSeats}/{trip.total_seats} ghế đã nhận ·{" "}
                        {trip.pending_count || 0} yêu cầu chờ duyệt)
                      </span>
                    </div>

                    <TripSeatMap trip={trip} />

                    {/* 4. Danh sách chi tiết từng Hành khách bên trong chuyến xe này */}
                    {activeBookings.length === 0 ? (
                      <p className="mt-3 text-xs text-slate-400 italic">
                        Chưa có hành khách nào đặt chỗ trong chuyến xe này.
                      </p>
                    ) : (
                      <div className="mt-4 space-y-2.5">
                        {activeBookings.map((b) => {
                          const bSt = BOOKING_STATUS[b.status] || BOOKING_STATUS.PENDING;
                          const myRev = b.reviews?.find((r) => r.reviewer_id === user.id);
                          return (
                            <div
                              key={b.id}
                              className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                            >
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className={`font-bold px-2.5 py-0.5 rounded-full ${bSt.cls}`}>{bSt.label}</span>
                                  <span className="font-bold text-sm text-slate-900 dark:text-white">
                                    {b.passenger?.full_name}
                                  </span>
                                  <span className="text-amber-500 font-semibold flex items-center gap-0.5">
                                    <Star className="w-3.5 h-3.5 fill-amber-400" />
                                    {b.passenger?.pax_rating_avg}
                                  </span>
                                  <span className="font-bold text-blue-600 dark:text-blue-400">
                                    · {b.booking_mode === "CHARTER" ? "Bao nguyên chuyến" : `${b.seats_booked} người đi ghép`}
                                    {b.segment_km != null ? ` · ${b.segment_km} km` : ""} ({b.total_price.toLocaleString("vi-VN")}đ)
                                  </span>
                                  {b.is_paid && (
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                                      Đã thu tiền
                                    </span>
                                  )}
                                </div>
                                <p className="text-slate-600 dark:text-slate-300">
                                  Đón: <strong>{b.pickup_name || trip.origin_name}</strong> → Trả:{" "}
                                  <strong>{b.dropoff_name || trip.dest_name}</strong>
                                  {b.pickup_eta_at && (
                                    <span className="ml-2 text-indigo-600 dark:text-indigo-400 font-semibold">
                                      (Dự kiến đón lúc {formatTimeVN(b.pickup_eta_at)})
                                    </span>
                                  )}
                                </p>
                                {b.pickup_note && <p className="text-slate-500 italic">Ghi chú khách: "{b.pickup_note}"</p>}
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {b.passenger?.phone && ["CONFIRMED", "COMPLETED"].includes(b.status) && (
                                  <a
                                    href={`tel:${b.passenger.phone}`}
                                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold"
                                  >
                                    <Phone className="w-3.5 h-3.5" /> {b.passenger.phone}
                                  </a>
                                )}
                                <button
                                  type="button" onClick={() => openChat(trip.id, b.passenger_id)}
                                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 font-semibold"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" /> Nhắn tin
                                </button>

                                {b.status === "PENDING" && (
                                  <>
                                    <button
                                      type="button" onClick={() => doApprove(b.id)}
                                      className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold shadow-sm"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" /> Nhận khách
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => { setReasonModal({ mode: "reject", id: b.id, title: `Từ chối ${b.passenger?.full_name}` }); setReasonText(""); }}
                                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 font-bold"
                                    >
                                      <XCircle className="w-3.5 h-3.5" /> Từ chối
                                    </button>
                                  </>
                                )}

                                {(b.status === "CONFIRMED" || b.status === "COMPLETED") && !b.is_paid && (
                                  <button
                                    type="button" onClick={() => doMarkPaid(b.id)}
                                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-bold"
                                  >
                                    <DollarSign className="w-3.5 h-3.5" /> Đã thu tiền
                                  </button>
                                )}

                                {b.status === "CONFIRMED" && curStatus === "IN_PROGRESS" && (
                                  <button
                                    type="button" onClick={() => doNoShow(b.id)}
                                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-50 text-rose-600 font-bold"
                                  >
                                    <UserX className="w-3.5 h-3.5" /> Vắng mặt
                                  </button>
                                )}

                                {b.status === "CONFIRMED" && ["OPEN", "FULL"].includes(curStatus) && (
                                  <button
                                    type="button"
                                    onClick={() => { setReasonModal({ mode: "cancel_booking", id: b.id, title: `Hủy chỗ của ${b.passenger?.full_name}` }); setReasonText(""); }}
                                    className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 font-semibold"
                                  >
                                    Hủy khách này
                                  </button>
                                )}

                                {b.status === "COMPLETED" && !myRev && (
                                  <button
                                    type="button"
                                    onClick={() => { setReviewModal({ booking: b, targetName: b.passenger?.full_name }); setRating(5); }}
                                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-amber-500 text-white font-bold"
                                  >
                                    <Star className="w-3.5 h-3.5 fill-white" /> Đánh giá khách
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {cancelledBookings.length > 0 && (
                      <p className="mt-2 text-[11px] text-slate-400">
                        Đã hủy / từ chối trước đó: {cancelledBookings.map((cb) => `${cb.passenger?.full_name} (${cb.status})`).join(", ")}
                      </p>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* ==================== KHÔNG GIAN 2: HÀNH KHÁCH QUẢN LÝ CHỖ ĐÃ ĐẶT ==================== */
        <div className="space-y-4">
          {/* Bộ lọc của Hành khách (Trượt tab layoutId chuẩn iOS) */}
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            {[
              { k: "active", label: `Sắp khởi hành & Đang đi (${activePaxBookings.length})` },
              { k: "completed", label: `Đã hoàn thành (${completedPaxBookings.length})` },
              { k: "cancelled", label: `Đã hủy / Từ chối (${cancelledPaxBookings.length})` },
            ].map((tb) => {
              const active = paxFilter === tb.k;
              return (
                <button
                  key={tb.k}
                  type="button"
                  onClick={() => setPaxFilter(tb.k)}
                  className={`relative px-3.5 py-2 rounded-xl transition ${
                    active
                      ? "text-white"
                      : "bg-white dark:bg-[#1E293B] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="pax-filter-pill"
                      transition={IOS_SPRING}
                      className="absolute inset-0 rounded-xl bg-blue-600 shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{tb.label}</span>
                </button>
              );
            })}
          </div>

          {displayedPaxBookings.length === 0 ? (
            <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-10 text-center space-y-3 shadow-sm">
              <p className="text-sm font-bold text-slate-800 dark:text-white">Chưa có đặt chỗ nào trong mục này</p>
              <button onClick={() => navigate("/")} className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold">
                Tìm chuyến xe ngay
              </button>
            </div>
          ) : (
            displayedPaxBookings.map((b, idx) => {
              const st = BOOKING_STATUS[b.status] || BOOKING_STATUS.PENDING;
              const live = liveMap[b.trip_id];
              const myReview = b.reviews?.find((r) => r.reviewer_id === user.id);
              const tripStatus = live?.status || b.trip?.status;
              const eta = live?.eta_at || b.trip?.eta_at || b.trip?.planned_arrival_time;
              const canEditBooking = ["PENDING", "CONFIRMED"].includes(b.status) && ["OPEN", "FULL"].includes(tripStatus);

              return (
                <div
                  key={b.id}
                  className={`bg-white dark:bg-[#1E293B] rounded-3xl p-5 sm:p-6 shadow-sm border transition ${
                    String(focusBookingId) === String(b.id)
                      ? "border-blue-500 ring-2 ring-blue-500/20"
                      : "border-slate-100 dark:border-slate-700/70"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {paxFilter === "active" && (
                        <span className="px-2.5 py-1 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-extrabold">
                          Chuyến #{idx + 1} · {formatDateTimeVN(b.trip?.departure_time)}
                        </span>
                      )}
                      {paxFilter !== "active" && (
                        <span className="text-xs font-bold text-slate-500">{formatDateTimeVN(b.trip?.departure_time)}</span>
                      )}
                      <span className={`text-xs font-bold px-3 py-1 rounded-full ${st.cls}`}>{st.label}</span>
                      <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                        b.booking_mode === "CHARTER"
                          ? "bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300"
                          : "bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300"
                      }`}>
                        {b.booking_mode === "CHARTER" ? "Bao nguyên chuyến" : `Đi ghép · ${b.seats_booked} người`}
                        {b.segment_km != null ? ` · ${b.segment_km} km` : ""}
                      </span>
                      {b.trip?.is_dispatched && (
                        <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300">
                          Chuyến điều phối
                        </span>
                      )}
                      {b.is_paid && (
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                          Đã thanh toán
                        </span>
                      )}
                    </div>
                    <span className="text-base font-extrabold text-amber-600 dark:text-amber-400">
                      {b.total_price.toLocaleString("vi-VN")}đ
                    </span>
                  </div>

                  <BookingStepper status={b.status} tripStatus={tripStatus} />

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl">
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold uppercase text-slate-400">Điểm đón & Trả của bạn</p>
                      <p className="font-bold text-slate-900 dark:text-white">🟢 Đón tại: {b.pickup_name || b.trip?.origin_name}</p>
                      <p className="font-bold text-slate-700 dark:text-slate-200">🔴 Trả tại: {b.dropoff_name || b.trip?.dest_name}</p>
                      {b.pickup_note && <p className="text-slate-500 italic">Ghi chú của bạn: "{b.pickup_note}"</p>}
                      {b.pickup_eta_at && (
                        <p className="text-blue-600 dark:text-blue-400 font-bold">
                          Dự kiến xe tới điểm đón: {formatTimeVN(b.pickup_eta_at)}
                        </p>
                      )}
                      {eta && (
                        <p className="text-slate-600 dark:text-slate-300">
                          Dự kiến đến nơi: <strong>{formatTimeVN(eta)}</strong>
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold uppercase text-slate-400">Tài xế, Phương tiện & Bạn đồng hành</p>
                      <p className="text-slate-800 dark:text-slate-100 font-bold">
                        Tài xế: {b.driver_contact?.full_name || b.trip?.driver?.full_name} ·{" "}
                        <span className="text-amber-500">★ {b.trip?.driver?.rating_avg}</span>
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">
                        Xe {b.trip?.vehicle?.brand} {b.trip?.vehicle?.model} · Biển số <strong>{b.trip?.vehicle?.license_plate}</strong>
                      </p>
                      {b.co_passengers && b.co_passengers.length > 0 && (
                        <div className="pt-1">
                          <span className="text-slate-500">Hành khách cùng chuyến: </span>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {b.co_passengers.map((cp) => `${cp.full_name} (${cp.seats_booked} ghế)`).join(", ")}
                          </span>
                        </div>
                      )}
                      {b.cancel_reason && <p className="text-rose-500 font-semibold">Lý do hủy/từ chối: {b.cancel_reason}</p>}
                    </div>
                  </div>

                  {/* Thanh công cụ Quản lý chỗ của Hành khách */}
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button" onClick={() => b.trip && setWatchingTrip(b.trip)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-semibold"
                    >
                      <MapIcon className="w-4 h-4 text-blue-600" /> Xem lộ trình trên bản đồ
                    </button>

                    <div className="flex flex-wrap gap-2">
                      {b.driver_contact?.phone && (
                        <a
                          href={`tel:${b.driver_contact.phone}`}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold"
                        >
                          <Phone className="w-3.5 h-3.5" /> Gọi tài xế ({b.driver_contact.phone})
                        </a>
                      )}
                      {!["CANCELLED", "REJECTED", "EXPIRED"].includes(b.status) && (
                        <button
                          type="button" onClick={() => openChat(b.trip_id)}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold transition"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>{b.status === "COMPLETED" ? "Xem lịch sử trò chuyện" : "Nhắn tin tài xế"}</span>
                        </button>
                      )}

                      {canEditBooking && (
                        <button
                          type="button" onClick={() => openEditBooking(b)}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 text-xs font-bold"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Đổi điểm đón / Số ghế
                        </button>
                      )}

                      {b.status === "COMPLETED" && !myReview && (
                        <button
                          type="button"
                          onClick={() => { setReviewModal({ booking: b, targetName: b.trip?.driver?.full_name }); setRating(5); }}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 text-white text-xs font-bold"
                        >
                          <Star className="w-3.5 h-3.5 fill-white" /> Đánh giá chuyến đi
                        </button>
                      )}

                      {canEditBooking && (
                        <button
                          type="button"
                          onClick={() => { setReasonModal({ mode: "cancel_booking", id: b.id, title: "Hủy chỗ đã đặt" }); setReasonText(""); }}
                          className="px-4 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 text-xs font-semibold"
                        >
                          Hủy chỗ
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* iOS Bottom Sheet Sửa chuyến xe (Tài xế) */}
      <IosBottomSheet
        open={Boolean(editTripModal)}
        onClose={() => setEditTripModal(null)}
        maxWidthClass="max-w-lg"
      >
        {editTripModal && (
          <form onSubmit={doSaveEditTrip} className="space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Chỉnh sửa chuyến xe</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {editTripModal.origin_name.split(",")[0]} → {editTripModal.dest_name.split(",")[0]}
              </p>
            </div>

            {(editTripModal.confirmed_count || 0) === 0 ? (
              <div className="space-y-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700">
                <div>
                  <label className="block text-xs font-semibold mb-1">Điểm đi</label>
                  <PlaceSearchInput
                    valueLabel={editTripOrigin?.label || ""}
                    onSelect={(p) => p && setEditTripOrigin((prev) => ({ ...prev, ...p }))}
                    showGps
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Điểm đến</label>
                  <PlaceSearchInput
                    valueLabel={editTripDest?.label || ""}
                    onSelect={(p) => p && setEditTripDest((prev) => ({ ...prev, ...p }))}
                    accentColor="rose"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Giờ khởi hành</label>
                  <input
                    type="datetime-local"
                    required
                    value={editTripDeparture}
                    onChange={(e) => setEditTripDeparture(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]"
                  />
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 px-3 py-2 rounded-xl">
                Chuyến xe đã có hành khách được duyệt nên điểm đi/đến và giờ khởi hành được giữ cố định. Bạn vẫn có thể điều chỉnh số ghế, chi phí và ghi chú.
              </p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Tổng ghế chia sẻ (Tối đa 32)</label>
                <input
                  type="number"
                  min={Math.max(1, editTripModal.total_seats - editTripModal.available_seats)}
                  max={Math.min(32, editTripModal.vehicle?.max_shared_seats || 32)}
                  value={editTripSeats}
                  onChange={(e) => setEditTripSeats(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Chi phí / ghế (VNĐ)</label>
                <input
                  type="number"
                  min={0}
                  step={5000}
                  value={editTripPrice}
                  onChange={(e) => setEditTripPrice(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]"
                />
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={editTripAuto}
                onChange={(e) => setEditTripAuto(e.target.checked)}
              />
              <span>Tự động nhận khách khi còn ghế trống</span>
            </label>
            <div>
              <label className="block text-xs font-semibold mb-1">Ghi chú chuyến đi</label>
              <textarea
                rows={2}
                value={editTripNotes}
                onChange={(e) => setEditTripNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditTripModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                Đóng
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-amber-500 text-white text-xs font-bold"
              >
                Lưu thay đổi
              </button>
            </div>
          </form>
        )}
      </IosBottomSheet>

      {/* iOS Bottom Sheet Sửa chỗ đã đặt (Hành khách) */}
      <IosBottomSheet
        open={Boolean(editBookingModal)}
        onClose={() => setEditBookingModal(null)}
        maxWidthClass="max-w-lg"
      >
        {editBookingModal && (
          <form onSubmit={doSaveEditBooking} className="space-y-3.5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Thay đổi lộ trình đón trả & Hình thức đặt chuyến
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {[
                { k: "SHARED", title: "Đi ghép theo chặng" },
                { k: "CHARTER", title: "Bao nguyên chuyến" },
              ].map((m) => (
                <button
                  key={m.k}
                  type="button"
                  onClick={() => setEditBkMode(m.k)}
                  className={`px-3 py-2 rounded-xl border text-xs font-bold transition ${
                    editBkMode === m.k
                      ? "border-blue-600 bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300"
                      : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {m.title}
                </button>
              ))}
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Điểm đón của bạn</label>
              <PlaceSearchInput
                valueLabel={editBkPickup?.label || ""}
                onSelect={(p) => p && setEditBkPickup((prev) => ({ ...prev, ...p }))}
                showGps
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Điểm trả của bạn</label>
              <PlaceSearchInput
                valueLabel={editBkDropoff?.label || ""}
                onSelect={(p) => p && setEditBkDropoff((prev) => ({ ...prev, ...p }))}
                accentColor="rose"
              />
            </div>
            {editBkQuote && (
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300">
                  Quãng đường mới: <strong>{editBkQuote.segment_km} km</strong>
                </span>
                <span className="font-extrabold text-amber-600 dark:text-amber-400">
                  Cước mới: {editBkQuote.total_price.toLocaleString("vi-VN")}đ
                </span>
              </div>
            )}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold">
                Số lượng ghế đặt (Tối đa {(editBookingModal.trip?.available_seats || 0) + editBookingModal.seats_booked} ghế)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {Array.from(
                  {
                    length: Math.min(
                      6,
                      Math.max(1, (editBookingModal.trip?.available_seats || 0) + editBookingModal.seats_booked)
                    ),
                  },
                  (_, i) => i + 1
                ).map((n) => {
                  const active = Number(editBkSeats) === n;
                  return (
                    <motion.button
                      key={n}
                      type="button"
                      whileTap={IOS_SEAT_TAP}
                      transition={IOS_BOUNCY_SPRING}
                      onClick={() => setEditBkSeats(n)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                        active
                          ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                          : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                      }`}
                    >
                      {n} ghế
                    </motion.button>
                  );
                })}
                {(editBookingModal.trip?.available_seats || 0) + editBookingModal.seats_booked > 6 && (
                  <input
                    type="number"
                    min={1}
                    max={(editBookingModal.trip?.available_seats || 0) + editBookingModal.seats_booked}
                    value={editBkSeats}
                    onChange={(e) => setEditBkSeats(e.target.value)}
                    className="w-24 px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]"
                  />
                )}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Ghi chú điểm đón</label>
              <input
                type="text"
                value={editBkNote}
                onChange={(e) => setEditBkNote(e.target.value)}
                placeholder="Ví dụ: Em đợi ở sảnh tòa nhà..."
                className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditBookingModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                Đóng
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold"
              >
                Cập nhật chỗ đặt
              </button>
            </div>
          </form>
        )}
      </IosBottomSheet>

      {/* iOS Bottom Sheet Nhập lý do Hủy / Từ chối */}
      <IosBottomSheet
        open={Boolean(reasonModal)}
        onClose={() => setReasonModal(null)}
        maxWidthClass="max-w-md"
      >
        {reasonModal && (
          <form onSubmit={doConfirmReason} className="space-y-3.5">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {reasonModal.title}
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {(reasonModal.mode === "cancel_trip"
                ? [
                    "Thay đổi lịch trình đột xuất",
                    "Xe cần bảo dưỡng kỹ thuật",
                    "Chưa đủ khách đi chung",
                  ]
                : reasonModal.mode === "reject"
                ? [
                    "Điểm đón không thuận đường",
                    "Chuyến xe đã đủ hành khách",
                    "Không kịp thời gian đón",
                  ]
                : [
                    "Thay đổi kế hoạch di chuyển",
                    "Đặt nhầm khung giờ / chuyến xe",
                    "Đã tìm được phương tiện khác",
                  ]
              ).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setReasonText(chip)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition ${
                    reasonText === chip
                      ? "bg-rose-600 text-white border-rose-600"
                      : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
                  }`}
                >
                  {chip}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={reasonText}
              onChange={(e) => setReasonText(e.target.value)}
              placeholder="Chọn nhanh lý do ở trên hoặc nhập lý do cụ thể..."
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReasonModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                Đóng
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm"
              >
                Xác nhận hủy
              </button>
            </div>
          </form>
        )}
      </IosBottomSheet>

      {/* iOS Bottom Sheet Đánh giá 1-5 sao nảy theo lò xo */}
      <IosBottomSheet
        open={Boolean(reviewModal)}
        onClose={() => setReviewModal(null)}
        maxWidthClass="max-w-md"
      >
        {reviewModal && (
          <form onSubmit={doSubmitReview} className="space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Đánh giá {reviewModal.targetName}
            </h3>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((s) => (
                <motion.button
                  key={s}
                  type="button"
                  whileTap={IOS_SEAT_TAP}
                  transition={IOS_BOUNCY_SPRING}
                  onClick={() => setRating(s)}
                  className={`p-2.5 rounded-xl border ${
                    rating >= s
                      ? "bg-amber-50 border-amber-300 text-amber-500"
                      : "border-slate-200 dark:border-slate-700 text-slate-300"
                  }`}
                >
                  <Star className={`w-6 h-6 ${rating >= s ? "fill-amber-400" : ""}`} />
                </motion.button>
              ))}
            </div>
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                Đóng
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-amber-500 text-white text-xs font-bold"
              >
                Gửi đánh giá
              </button>
            </div>
          </form>
        )}
      </IosBottomSheet>

      {/* iOS Bottom Sheet Nhân bản chuyến đi */}
      <IosBottomSheet
        open={Boolean(cloneTrip)}
        onClose={() => setCloneTrip(null)}
        maxWidthClass="max-w-md"
      >
        {cloneTrip && (
          <form onSubmit={doCloneTrip} className="space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Nhân bản chuyến đi
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tạo thêm chuyến cùng lộ trình & giờ chạy cho các ngày kế tiếp:
            </p>
            <input
              type="number"
              min={1}
              max={14}
              value={cloneDays}
              onChange={(e) => setCloneDays(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCloneTrip(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
              >
                Đóng
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-amber-500 text-white text-xs font-bold"
              >
                Nhân bản
              </button>
            </div>
          </form>
        )}
      </IosBottomSheet>
    </div>
  );
}
