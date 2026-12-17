import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import apiClient, { formatDateTimeVN, formatDuration, formatTimeVN, PRESET_LOCATIONS } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { IOS_SPRING, IOS_SEAT_TAP, IOS_BOUNCY_SPRING, IosBottomSheet } from "../utils/iosMotion";
import RouteMap from "../components/RouteMap";
import PlaceSearchInput from "../components/PlaceSearchInput";
import {
  Search, Calendar, Star, MessageSquare, Compass, Megaphone, ArrowLeftRight, Map as MapIcon, List, Info,
} from "lucide-react";

// datetime-local cần giờ địa phương, không phải chuỗi UTC từ toISOString()
const toLocalInput = (dateObj) => {
  const local = new Date(dateObj.getTime() - dateObj.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};

const STATUS_BADGE = {
  OPEN: { text: "Còn chỗ", cls: "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  FULL: { text: "Đã đủ chỗ", cls: "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  IN_PROGRESS: { text: "Đang chạy", cls: "bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300" },
  COMPLETED: { text: "Hoàn thành", cls: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300" },
  CANCELLED: { text: "Đã hủy", cls: "bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300" },
  EXPIRED: { text: "Đã qua giờ", cls: "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400" },
};

export default function ExplorePage() {
  const { user, activeRole, setActiveRole, showToast } = useAuth();
  const navigate = useNavigate();
  const isDriverMode = activeRole === "driver";

  const [viewMode, setViewMode] = useState("trips"); // trips | requests
  const [mobileTab, setMobileTab] = useState("list"); // list | map
  const [trips, setTrips] = useState([]);
  const [myBookingsMap, setMyBookingsMap] = useState({});
  const [totalTrips, setTotalTrips] = useState(0);
  const [selectedTrip, setSelectedTrip] = useState(null);
  const [loading, setLoading] = useState(true);

  const [originPlace, setOriginPlace] = useState(null);
  const [destPlace, setDestPlace] = useState(null);
  const [radiusKm, setRadiusKm] = useState(3);
  const [dateFilter, setDateFilter] = useState("");
  const [minSeats, setMinSeats] = useState(1);
  const [sortBy, setSortBy] = useState("departure_asc");
  const [includePast, setIncludePast] = useState(false);

  // Modal Đặt chuyến theo lộ trình riêng trên chuyến xe
  const [bookingTrip, setBookingTrip] = useState(null);
  const [bookingMode, setBookingMode] = useState("SHARED"); // SHARED | CHARTER
  const [seatsBooked, setSeatsBooked] = useState(1);
  const [pickupPlace, setPickupPlace] = useState(null);
  const [dropoffPlace, setDropoffPlace] = useState(null);
  const [pickupNote, setPickupNote] = useState("");
  const [quoteData, setQuoteData] = useState(null);
  const [quoteError, setQuoteError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Đặt chuyến mới chờ điều phối / ghép chuyến
  const [rideRequests, setRideRequests] = useState([]);
  const [myOpenTrips, setMyOpenTrips] = useState([]);
  const [rrOrigin, setRrOrigin] = useState(PRESET_LOCATIONS[0]);
  const [rrDest, setRrDest] = useState(PRESET_LOCATIONS[2]);
  const [rrFrom, setRrFrom] = useState(() => toLocalInput(new Date(Date.now() + 2 * 3600000)));
  const [rrTo, setRrTo] = useState(() => toLocalInput(new Date(Date.now() + 5 * 3600000)));
  const [rrSeats, setRrSeats] = useState(1);
  const [rrMode, setRrMode] = useState("SHARED");
  const [rrQuote, setRrQuote] = useState(null);
  const [rrNote, setRrNote] = useState("");

  // overrides cho phép gọi lại API ngay với bộ lọc mới trong cùng render (ví dụ nút "Xem tất cả chuyến"),
  // tránh dùng closure cũ của fetchTrips sau khi setState.
  const fetchTrips = async (overrides = {}) => {
    const f = {
      originPlace, destPlace, dateFilter, minSeats, radiusKm, sortBy, includePast,
      ...overrides,
    };
    setLoading(true);
    try {
      const params = { min_seats: f.minSeats, sort: f.sortBy, include_past: f.includePast, radius_km: f.radiusKm };
      if (f.originPlace) { params.origin_lat = f.originPlace.lat; params.origin_lng = f.originPlace.lng; }
      if (f.destPlace) { params.dest_lat = f.destPlace.lat; params.dest_lng = f.destPlace.lng; }
      if (f.dateFilter) params.date = f.dateFilter;

      const reqs = [apiClient.get("/api/trips", { params })];
      if (user) {
        reqs.push(apiClient.get("/api/bookings/my").catch(() => ({ data: [] })));
      }
      const [res, myBRes] = await Promise.all(reqs);
      setTrips(res.data.items);
      setTotalTrips(res.data.total);
      setSelectedTrip(res.data.items[0] || null);
      const bMap = {};
      if (myBRes && myBRes.data) {
        (myBRes.data || []).forEach((b) => {
          if (["PENDING", "CONFIRMED", "COMPLETED"].includes(b.status)) {
            bMap[b.trip_id] = b;
          }
        });
      }
      setMyBookingsMap(bMap);
    } catch {
      showToast("Không thể tải danh sách chuyến", "Vui lòng thử lại sau.", "error");
    } finally {
      setLoading(false);
    }
  };

  const fetchRideRequests = async () => {
    try {
      const reqs = [apiClient.get("/api/ride-requests")];
      if (user) {
        reqs.push(apiClient.get("/api/trips/my").catch(() => ({ data: [] })));
      }
      const [rrRes, myRes] = await Promise.all(reqs);
      setRideRequests(rrRes.data);
      setMyOpenTrips((myRes?.data || []).filter((t) => t.status === "OPEN"));
    } catch {}
  };

  useEffect(() => { fetchTrips(); }, [sortBy, includePast, radiusKm, user?.id]);
  useEffect(() => { if (viewMode === "requests") fetchRideRequests(); }, [viewMode]);

  // Tự động báo giá theo số km chặng thực tế khi khách đổi Điểm đón / Điểm trả / Hình thức / Số người
  useEffect(() => {
    if (!bookingTrip) {
      setQuoteData(null);
      setQuoteError("");
      return;
    }
    let cancelled = false;
    apiClient
      .post("/api/bookings/quote", {
        trip_id: bookingTrip.id,
        seats_booked: Number(seatsBooked) || 1,
        booking_mode: bookingMode,
        pickup_lat: pickupPlace?.lat ?? bookingTrip.origin_lat,
        pickup_lng: pickupPlace?.lng ?? bookingTrip.origin_lng,
        dropoff_lat: dropoffPlace?.lat ?? bookingTrip.dest_lat,
        dropoff_lng: dropoffPlace?.lng ?? bookingTrip.dest_lng,
      })
      .then((res) => {
        if (!cancelled) {
          setQuoteData(res.data);
          setQuoteError("");
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setQuoteData(null);
          setQuoteError(err.response?.data?.detail || "Không thể tính giá cho đoạn lộ trình này");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    bookingTrip?.id,
    bookingMode,
    seatsBooked,
    pickupPlace?.lat,
    pickupPlace?.lng,
    dropoffPlace?.lat,
    dropoffPlace?.lng,
  ]);

  // Tự động báo giá lộ trình cho tab Đặt chuyến mới chờ điều phối
  useEffect(() => {
    if (viewMode !== "requests" || !rrOrigin?.lat || !rrDest?.lat) return;
    let cancelled = false;
    apiClient
      .post("/api/ride-requests/quote", {
        origin_lat: rrOrigin.lat,
        origin_lng: rrOrigin.lng,
        dest_lat: rrDest.lat,
        dest_lng: rrDest.lng,
        seats: Number(rrSeats) || 1,
        booking_mode: rrMode,
      })
      .then((res) => {
        if (!cancelled) setRrQuote(res.data);
      })
      .catch(() => {
        if (!cancelled) setRrQuote(null);
      });
    return () => {
      cancelled = true;
    };
  }, [viewMode, rrOrigin?.lat, rrOrigin?.lng, rrDest?.lat, rrDest?.lng, rrSeats, rrMode]);

  const swapLocations = () => {
    const tmp = originPlace;
    setOriginPlace(destPlace);
    setDestPlace(tmp);
  };

  const requireLoginForGuest = (actionText) => {
    showToast(
      "Yêu cầu đăng nhập / đăng ký",
      `Vui lòng đăng nhập hoặc tạo tài khoản để ${actionText}.`,
      "info"
    );
    navigate("/login", { state: { from: "/" } });
  };

  const handleOpenBooking = (trip) => {
    if (!user) {
      requireLoginForGuest("đặt chuyến xe");
      return;
    }
    setBookingTrip(trip);
    setBookingMode("SHARED");
    setSeatsBooked(1);
    setPickupPlace(
      originPlace
        ? { label: originPlace.label, lat: originPlace.lat, lng: originPlace.lng }
        : { label: trip.origin_name, lat: trip.origin_lat, lng: trip.origin_lng }
    );
    setDropoffPlace(
      destPlace
        ? { label: destPlace.label, lat: destPlace.lat, lng: destPlace.lng }
        : { label: trip.dest_name, lat: trip.dest_lat, lng: trip.dest_lng }
    );
    setPickupNote("");
  };

  const handleConfirmBooking = async (e) => {
    e.preventDefault();
    if (!bookingTrip) return;
    setSubmitting(true);
    try {
      await apiClient.post("/api/bookings", {
        trip_id: bookingTrip.id,
        seats_booked: Number(seatsBooked),
        booking_mode: bookingMode,
        pickup_name: pickupPlace?.label || bookingTrip.origin_name,
        pickup_lat: pickupPlace?.lat ?? bookingTrip.origin_lat,
        pickup_lng: pickupPlace?.lng ?? bookingTrip.origin_lng,
        dropoff_name: dropoffPlace?.label || bookingTrip.dest_name,
        dropoff_lat: dropoffPlace?.lat ?? bookingTrip.dest_lat,
        dropoff_lng: dropoffPlace?.lng ?? bookingTrip.dest_lng,
        pickup_note: pickupNote || undefined,
      });
      setBookingTrip(null);
      setActiveRole("passenger");
      showToast(
        bookingTrip.auto_accept ? "Đặt chỗ thành công!" : "Đã gửi yêu cầu đặt chỗ",
        "Đang chuyển tới trang Quản lý chỗ đặt của bạn...",
        "success"
      );
      navigate("/bookings");
    } catch (err) {
      showToast("Chưa thể đặt chỗ", err.response?.data?.detail || "Vui lòng kiểm tra lại thông tin.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenChat = async (trip) => {
    if (!user) {
      requireLoginForGuest("nhắn tin trao đổi với tài xế");
      return;
    }
    try {
      const res = await apiClient.post("/api/conversations", { trip_id: trip.id });
      navigate(`/messages?conv=${res.data.id}`);
    } catch (err) {
      showToast("Không thể mở trò chuyện", err.response?.data?.detail || "", "error");
    }
  };

  const handleCreateRideRequest = async (e) => {
    e.preventDefault();
    if (!user) {
      requireLoginForGuest("gửi yêu cầu đặt chuyến theo lộ trình riêng");
      return;
    }
    try {
      await apiClient.post("/api/ride-requests", {
        origin_name: rrOrigin.label, origin_lat: rrOrigin.lat, origin_lng: rrOrigin.lng,
        dest_name: rrDest.label, dest_lat: rrDest.lat, dest_lng: rrDest.lng,
        depart_from: new Date(rrFrom).toISOString(), depart_to: new Date(rrTo).toISOString(),
        seats: Number(rrSeats), booking_mode: rrMode, note: rrNote,
      });
      showToast(
        "Đã gửi đơn đặt chuyến!",
        "Hệ thống điều phối hoặc tài xế cùng tuyến sẽ nhận và ghép chuyến cho bạn.",
        "success"
      );
      setRrNote("");
      fetchRideRequests();
    } catch (err) {
      showToast("Không thể gửi yêu cầu", err.response?.data?.detail || "", "error");
    }
  };

  const handleInvite = async (requestId, tripId) => {
    try {
      await apiClient.post(`/api/ride-requests/${requestId}/invite`, { trip_id: Number(tripId) });
      showToast("Đã gửi lời mời đi chung", "Hành khách sẽ nhận được thông báo ngay.", "success");
    } catch (err) {
      showToast("Không thể gửi lời mời", err.response?.data?.detail || "", "error");
    }
  };

  const accentBtn = isDriverMode
    ? "bg-amber-500 hover:bg-amber-600 shadow-amber-500/20"
    : "bg-blue-600 hover:bg-blue-700 shadow-blue-500/20";

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      {/* Tabs Chuyến có sẵn / Tin tìm xe với thanh trượt layoutId chuẩn iOS */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-2xl bg-white dark:bg-[#1E293B] p-1 text-xs font-bold shadow-sm border border-slate-100 dark:border-slate-700/70">
          {[
            { k: "trips", label: `Chuyến xe sẵn có (${totalTrips})`, icon: Compass },
            { k: "requests", label: "Đặt chuyến theo lộ trình riêng", icon: Megaphone },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = viewMode === tab.k;
            return (
              <button
                key={tab.k}
                type="button"
                onClick={() => setViewMode(tab.k)}
                className="relative px-4 py-2 rounded-xl flex items-center gap-1.5 transition"
              >
                {active && (
                  <motion.div
                    layoutId="explore-viewmode-pill"
                    transition={IOS_SPRING}
                    className={`absolute inset-0 rounded-xl ${
                      isDriverMode ? "bg-amber-500" : "bg-blue-600"
                    }`}
                  />
                )}
                <span
                  className={`relative z-10 flex items-center gap-1.5 ${
                    active ? "text-white" : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Nút chuyển Danh sách / Bản đồ trên Mobile */}
        {viewMode === "trips" && (
          <div className="flex lg:hidden rounded-xl bg-white dark:bg-[#1E293B] p-1 text-xs font-bold border border-slate-200 dark:border-slate-700">
            {[
              { k: "list", label: "Danh sách", icon: List },
              { k: "map", label: "Bản đồ", icon: MapIcon },
            ].map((tb) => {
              const Icon = tb.icon;
              const active = mobileTab === tb.k;
              return (
                <button
                  key={tb.k}
                  type="button"
                  onClick={() => setMobileTab(tb.k)}
                  className="relative px-3 py-1.5 rounded-lg flex items-center gap-1"
                >
                  {active && (
                    <motion.div
                      layoutId="explore-mobile-tab-pill"
                      transition={IOS_SPRING}
                      className="absolute inset-0 rounded-lg bg-blue-600"
                    />
                  )}
                  <span
                    className={`relative z-10 flex items-center gap-1 ${
                      active ? "text-white" : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" /> {tb.label}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {viewMode === "trips" ? (
        <>
          {/* Thanh tìm kiếm 1 hàng gọn + Đảo chiều + GPS */}
          <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-100 dark:border-slate-700/70 space-y-3">
            <form
              onSubmit={(e) => { e.preventDefault(); fetchTrips(); }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center"
            >
              <div className="lg:col-span-4">
                <PlaceSearchInput
                  valueLabel={originPlace?.label || ""}
                  onSelect={(p) => setOriginPlace(p)}
                  placeholder="Bạn muốn đón ở đâu?"
                  allowClear
                  showGps
                />
              </div>

              <div className="lg:col-span-1 flex justify-center">
                <button
                  type="button" onClick={swapLocations} title="Đảo chiều điểm đi & điểm đến"
                  className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                </button>
              </div>

              <div className="lg:col-span-4">
                <PlaceSearchInput
                  valueLabel={destPlace?.label || ""}
                  onSelect={(p) => setDestPlace(p)}
                  placeholder="Bạn muốn đến đâu?"
                  accentColor="rose"
                  allowClear
                />
              </div>

              <div className="lg:col-span-3 flex gap-2">
                <div className="relative flex-1">
                  <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                  <input
                    type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)}
                    className="w-full pl-9 pr-2 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className={`px-5 py-2.5 rounded-xl text-white font-bold text-sm shadow-md flex items-center gap-1.5 transition shrink-0 ${accentBtn}`}
                >
                  <Search className="w-4 h-4" />
                  <span>Tìm</span>
                </button>
              </div>
            </form>

            {/* Hàng chip lọc nhanh gọn gàng */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={radiusKm} onChange={(e) => setRadiusKm(Number(e.target.value))}
                  className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium text-slate-700 dark:text-slate-200"
                >
                  <option value={1}>Quanh tuyến 1 km</option>
                  <option value={3}>Quanh tuyến 3 km</option>
                  <option value={5}>Quanh tuyến 5 km</option>
                  <option value={10}>Quanh tuyến 10 km</option>
                </select>
                <select
                  value={minSeats} onChange={(e) => setMinSeats(Number(e.target.value))}
                  className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium text-slate-700 dark:text-slate-200"
                >
                  <option value={1}>Từ 1 ghế trống</option>
                  <option value={2}>Từ 2 ghế trống</option>
                  <option value={3}>Từ 3 ghế trống</option>
                </select>
                <select
                  value={sortBy} onChange={(e) => setSortBy(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-medium text-slate-700 dark:text-slate-200"
                >
                  <option value="departure_asc">Sớm nhất</option>
                  <option value="price_asc">Giá tốt nhất</option>
                  <option value="rating_desc">Đánh giá cao</option>
                  <option value="distance_asc">Gần điểm đón</option>
                </select>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer text-slate-600 dark:text-slate-300">
                  <input type="checkbox" checked={includePast} onChange={(e) => setIncludePast(e.target.checked)} />
                  <span>Xem cả chuyến cũ</span>
                </label>
              </div>
              <span className="text-[11px] text-slate-400 flex items-center gap-1">
                <Info className="w-3.5 h-3.5" /> Thời gian đến dự kiến đã tính theo khung giờ trong ngày
              </span>
            </div>
          </div>

          {/* 2 cột: Danh sách (60%) + Bản đồ (40%) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className={`lg:col-span-7 space-y-4 ${mobileTab === "map" ? "hidden lg:block" : ""}`}>
              {loading ? (
                [1, 2, 3].map((sk) => (
                  <div key={sk} className="bg-white dark:bg-[#1E293B] rounded-2xl p-5 shadow-sm animate-pulse space-y-3">
                    <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/3" />
                    <div className="h-5 bg-slate-200 dark:bg-slate-700 rounded w-3/4" />
                    <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/2" />
                  </div>
                ))
              ) : trips.length === 0 ? (
                <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-10 text-center shadow-sm space-y-3">
                  <p className="text-base font-bold text-slate-800 dark:text-slate-100">Chưa tìm thấy chuyến phù hợp</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Bạn có thể tăng bán kính tìm kiếm lên 5–10 km hoặc đăng tin tìm xe để tài xế mời đi chung.
                  </p>
                  <div className="flex justify-center gap-2 pt-1">
                    <button
                      onClick={() => {
                        setOriginPlace(null); setDestPlace(null); setDateFilter(""); setMinSeats(1);
                        fetchTrips({ originPlace: null, destPlace: null, dateFilter: "", minSeats: 1 });
                      }}
                      className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
                    >
                      Xem tất cả chuyến
                    </button>
                    <button
                      onClick={() => setViewMode("requests")}
                      className={`px-4 py-2 rounded-xl text-white text-xs font-bold ${accentBtn}`}
                    >
                      Đăng tin tìm xe
                    </button>
                  </div>
                </div>
              ) : (
                trips.map((trip) => {
                  const badge = STATUS_BADGE[trip.status] || STATUS_BADGE.OPEN;
                  const isSelected = selectedTrip?.id === trip.id;
                  const isMyTrip = Boolean(user && trip.driver_id === user.id);
                  const initials = (trip.driver?.full_name || "TX").split(" ").slice(-2).map((w) => w[0]).join("").toUpperCase();

                  return (
                    <div
                      key={trip.id} onClick={() => setSelectedTrip(trip)}
                      className={`bg-white dark:bg-[#1E293B] rounded-2xl p-5 transition cursor-pointer shadow-sm ios-pressable ${
                        isSelected
                          ? "ring-2 ring-blue-500/40 shadow-md"
                          : "hover:shadow-md border border-slate-100 dark:border-slate-700/60"
                      }`}
                    >
                      {/* Hàng 1: Timeline giờ đi -> giờ đến + Giá nổi bật */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span className="text-base font-extrabold text-slate-900 dark:text-white">
                              {formatTimeVN(trip.departure_time)}
                            </span>
                            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                              <span className="w-6 h-[1.5px] bg-slate-300 dark:bg-slate-600" />
                              <span className="font-medium text-slate-500 dark:text-slate-400">
                                {trip.distance_km} km · {formatDuration(trip.est_duration_sec)}
                              </span>
                              <span className="w-6 h-[1.5px] bg-slate-300 dark:bg-slate-600" />
                            </div>
                            <span className="text-base font-bold text-slate-600 dark:text-slate-300">
                              {formatTimeVN(trip.eta_at || trip.planned_arrival_time)}
                            </span>
                          </div>
                          <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${badge.cls}`}>
                            {badge.text}
                          </span>
                        </div>

                        <div className="text-right shrink-0">
                          {trip.match?.segment_unit_price != null &&
                          trip.match.segment_unit_price < trip.price_per_seat ? (
                            <>
                              <span className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
                                {trip.match.segment_unit_price.toLocaleString("vi-VN")}đ
                              </span>
                              <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold block leading-tight">
                                chặng {trip.match.segment_km} km
                              </span>
                              <span className="text-[10px] text-slate-400 line-through block leading-tight">
                                Trọn tuyến: {trip.price_per_seat.toLocaleString("vi-VN")}đ
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="text-lg font-extrabold text-amber-600 dark:text-amber-400">
                                {trip.price_per_seat.toLocaleString("vi-VN")}đ
                              </span>
                              <span className="text-[11px] text-slate-400 block leading-none">
                                trọn tuyến ({trip.distance_km} km)
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Hàng 2: Lộ trình tối giản */}
                      <div className="mt-3.5 space-y-2 border-l-2 border-dashed border-slate-200 dark:border-slate-700 ml-1.5 pl-4">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                          {trip.origin_name}
                        </p>
                        <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 leading-snug">
                          {trip.dest_name}
                        </p>
                      </div>

                      {/* Nhãn khớp vị trí & Ngày đi */}
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{formatDateTimeVN(trip.departure_time)}</span>
                        {trip.match?.type === "CORRIDOR" && (
                          <span className="px-2 py-0.5 rounded-full bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-300 font-semibold">
                            Đón dọc đường (cách {trip.match.pickup_distance_km} km)
                          </span>
                        )}
                        {trip.match?.type === "ENDPOINT" && trip.match.pickup_distance_km !== null && (
                          <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-semibold">
                            Cách bạn {trip.match.pickup_distance_km} km
                          </span>
                        )}
                        {trip.auto_accept && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold">
                            Xác nhận ngay
                          </span>
                        )}
                        {trip.is_dispatched && (
                          <span className="px-2 py-0.5 rounded-full bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 font-semibold">
                            Chuyến điều phối
                          </span>
                        )}
                      </div>

                      {/* Hàng 3: Tài xế + Xe + Hành động */}
                      <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center">
                            {initials}
                          </div>
                          <div>
                            <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                              <span>{trip.driver?.full_name}</span>
                              {trip.driver?.rating_count > 0 && (
                                <span className="inline-flex items-center text-amber-500">
                                  <Star className="w-3.5 h-3.5 fill-amber-400 mr-0.5" />
                                  {trip.driver?.rating_avg}
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {trip.vehicle?.brand} {trip.vehicle?.model} · {trip.vehicle?.license_plate} ·{" "}
                              <strong className="text-emerald-600 dark:text-emerald-400">
                                Còn {trip.available_seats} ghế
                              </strong>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {!isMyTrip && (
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); handleOpenChat(trip); }}
                              className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition"
                              title="Nhắn tin với tài xế"
                            >
                              <MessageSquare className="w-4 h-4" />
                            </button>
                          )}
                          {!isMyTrip && myBookingsMap[trip.id] ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveRole("passenger");
                                navigate(`/bookings?focus_booking=${myBookingsMap[trip.id].id}`);
                              }}
                              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
                            >
                              Quản lý chỗ đã đặt ({myBookingsMap[trip.id].seats_booked} ghế)
                            </button>
                          ) : (
                            !isMyTrip && trip.status === "OPEN" && trip.available_seats > 0 && (
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); handleOpenBooking(trip); }}
                                className={`px-5 py-2.5 rounded-xl text-white text-xs font-bold shadow-sm transition ${accentBtn}`}
                              >
                                Đặt chuyến
                              </button>
                            )
                          )}
                          {isMyTrip && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveRole("driver");
                                navigate(`/bookings?focus_trip=${trip.id}`);
                              }}
                              className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-sm transition"
                            >
                              Quản lý chuyến ({trip.total_seats - trip.available_seats}/{trip.total_seats} khách)
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Bản đồ bên phải */}
            <div className={`lg:col-span-5 ${mobileTab === "list" ? "hidden lg:block" : ""}`}>
              <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-4 shadow-sm border border-slate-100 dark:border-slate-700/70 sticky top-24 space-y-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">Lộ trình chuyến xe</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedTrip
                      ? `${selectedTrip.origin_name.split(",")[0]} → ${selectedTrip.dest_name.split(",")[0]}`
                      : "Chọn một chuyến để xem tuyến đường"}
                  </p>
                </div>
                <RouteMap trips={trips} selectedTrip={selectedTrip} height="430px" />
              </div>
            </div>
          </div>
        </>
      ) : (
        /* TAB ĐẶT CHUYẾN THEO LỘ TRÌNH RIÊNG (GỬI VỀ TRUNG TÂM ĐIỀU PHỐI & TÀI XẾ) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white dark:bg-[#1E293B] rounded-2xl p-6 shadow-sm border border-slate-100 dark:border-slate-700/70 h-fit">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-1">
              Đặt chuyến theo lộ trình của bạn
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Chọn điểm đón và điểm trả bất kỳ — hệ thống tự đo số km thực tế để tính cước minh bạch và chuyển tới Điều phối viên chỉ định tài xế.
            </p>
            <form onSubmit={handleCreateRideRequest} className="space-y-3.5">
              {/* Hình thức đặt chuyến: Đi ghép vs Bao nguyên chuyến */}
              <div className="grid grid-cols-2 gap-2">
                {[
                  { k: "SHARED", title: "Đi ghép tiết kiệm", sub: "Chia cước theo km chặng" },
                  { k: "CHARTER", title: "Bao nguyên chuyến", sub: "Thuê riêng trọn xe" },
                ].map((m) => (
                  <button
                    key={m.k}
                    type="button"
                    onClick={() => setRrMode(m.k)}
                    className={`p-2.5 rounded-xl border text-left transition ${
                      rrMode === m.k
                        ? "border-blue-600 bg-blue-50/80 dark:bg-blue-500/15"
                        : "border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40"
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{m.title}</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{m.sub}</p>
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Điểm đón</label>
                <PlaceSearchInput valueLabel={rrOrigin.label} onSelect={(p) => p && setRrOrigin(p)} showGps />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Điểm đến</label>
                <PlaceSearchInput valueLabel={rrDest.label} onSelect={(p) => p && setRrDest(p)} accentColor="rose" />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Khởi hành từ</label>
                  <input type="datetime-local" required value={rrFrom} onChange={(e) => setRrFrom(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Muộn nhất</label>
                  <input type="datetime-local" required value={rrTo} onChange={(e) => setRrTo(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]" />
                </div>
              </div>
              <div className="flex gap-2.5 items-center">
                {rrMode === "SHARED" && (
                  <div className="w-24">
                    <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Số người</label>
                    <input type="number" min={1} max={16} value={rrSeats} onChange={(e) => setRrSeats(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]" />
                  </div>
                )}
                <div className="flex-1">
                  <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Ghi chú cho tài xế</label>
                  <input type="text" value={rrNote} onChange={(e) => setRrNote(e.target.value)} placeholder="Hành lý, điểm hẹn cụ thể..." className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]" />
                </div>
              </div>

              {rrQuote && (
                <div className="p-3.5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200/80 dark:border-emerald-800/60 space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-300 font-medium">
                      Quãng đường thực tế: <strong>{rrQuote.distance_km} km</strong> (~{formatDuration(rrQuote.est_duration_sec)})
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 font-bold text-[10px] text-emerald-700 dark:text-emerald-300">
                      {rrMode === "CHARTER" ? "Bao nguyên chuyến" : `${rrSeats} người đi ghép`}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between pt-1">
                    <span className="text-slate-600 dark:text-slate-300 font-semibold">Giá chuyến theo lộ trình:</span>
                    <span className="text-lg font-extrabold text-emerald-700 dark:text-emerald-300">
                      {(rrQuote.estimated_price || 0).toLocaleString("vi-VN")}đ
                    </span>
                  </div>
                </div>
              )}

              <button type="submit" className={`w-full py-3 rounded-xl text-white text-xs font-bold shadow-sm ${accentBtn}`}>
                Gửi đơn đặt chuyến để Điều phối Tài xế
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 space-y-4">
            {rrOrigin?.lat && rrDest?.lat && (
              <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-3.5 shadow-sm border border-slate-100 dark:border-slate-700/70">
                <RouteMap
                  pickerOrigin={rrOrigin}
                  pickerDest={rrDest}
                  alternativeRoutes={rrQuote?.polyline ? [{ polyline: rrQuote.polyline }] : []}
                  selectedRouteIndex={0}
                  height="230px"
                />
              </div>
            )}

            {rideRequests.length === 0 ? (
              <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-8 text-center text-sm text-slate-500">
                Hiện chưa có đơn đặt chuyến nào đang chờ điều phối.
              </div>
            ) : (
              rideRequests.map((rr) => (
                <div key={rr.id} className="bg-white dark:bg-[#1E293B] rounded-2xl p-4 shadow-sm border border-slate-100 dark:border-slate-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900 dark:text-white text-sm">{rr.user?.full_name}</span>
                      <span className={`px-2 py-0.5 rounded-full font-bold ${
                        rr.booking_mode === "CHARTER"
                          ? "bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300"
                          : "bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300"
                      }`}>
                        {rr.booking_mode === "CHARTER" ? "Bao nguyên chuyến" : `Đi ghép · ${rr.seats} người`}
                      </span>
                      {rr.distance_km > 0 && (
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          {rr.distance_km} km · {(rr.estimated_price || 0).toLocaleString("vi-VN")}đ
                        </span>
                      )}
                    </div>
                    <p className="text-slate-700 dark:text-slate-300">Đón: {rr.origin_name}</p>
                    <p className="text-slate-700 dark:text-slate-300">Đến: {rr.dest_name}</p>
                    <p className="text-slate-500 dark:text-slate-400">
                      {formatDateTimeVN(rr.depart_from)} → {formatDateTimeVN(rr.depart_to)}
                    </p>
                    {rr.note && <p className="italic text-slate-500">"{rr.note}"</p>}
                  </div>
                  {user && rr.user_id !== user.id && myOpenTrips.length > 0 && (
                    <div className="flex items-center gap-2 shrink-0">
                      <select id={`inv-${rr.id}`} className="px-2.5 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A] max-w-[180px]">
                        {myOpenTrips.map((t) => (
                          <option key={t.id} value={t.id}>{t.origin_name.split(",")[0]} → {t.dest_name.split(",")[0]}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleInvite(rr.id, document.getElementById(`inv-${rr.id}`).value)}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                      >
                        Mời đi chung
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* iOS Bottom Sheet Đặt chuyến theo lộ trình & Tính giá tự động theo chặng km */}
      <IosBottomSheet
        open={Boolean(bookingTrip)}
        onClose={() => setBookingTrip(null)}
        maxWidthClass="max-w-lg"
      >
        {bookingTrip && (
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Đặt chuyến cùng {bookingTrip.driver?.full_name}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Tuyến xe gốc: {bookingTrip.origin_name.split(",")[0]} → {bookingTrip.dest_name.split(",")[0]} ({bookingTrip.distance_km} km) ·{" "}
              {bookingTrip.vehicle?.brand} {bookingTrip.vehicle?.model} ({bookingTrip.vehicle?.license_plate})
            </p>

            <form onSubmit={handleConfirmBooking} className="mt-4 space-y-3.5">
              {/* Chọn hình thức: Đi ghép theo chặng vs Bao nguyên chuyến */}
              <div className="grid grid-cols-2 gap-2">
                {[
                  { k: "SHARED", title: "Đi ghép theo lộ trình", sub: "Tính cước đúng số km bạn đi" },
                  { k: "CHARTER", title: "Bao nguyên chuyến", sub: "Thuê trọn xe đoạn đường này" },
                ].map((m) => (
                  <button
                    key={m.k}
                    type="button"
                    onClick={() => setBookingMode(m.k)}
                    className={`p-2.5 rounded-xl border text-left transition ${
                      bookingMode === m.k
                        ? "border-blue-600 bg-blue-50/80 dark:bg-blue-500/15"
                        : "border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/50"
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{m.title}</p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{m.sub}</p>
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Điểm đón của bạn (dọc lộ trình xe chạy)
                </label>
                <PlaceSearchInput
                  valueLabel={pickupPlace?.label || ""}
                  onSelect={(p) => p && setPickupPlace((prev) => ({ ...prev, ...p }))}
                  showGps
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Điểm trả của bạn (dọc lộ trình xe chạy)
                </label>
                <PlaceSearchInput
                  valueLabel={dropoffPlace?.label || ""}
                  onSelect={(p) => p && setDropoffPlace((prev) => ({ ...prev, ...p }))}
                  accentColor="rose"
                />
              </div>

              {bookingMode === "SHARED" && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Số người đi cùng bạn{" "}
                    {quoteData
                      ? `(Đoạn đường này còn ${quoteData.available_seats_on_segment} chỗ trống)`
                      : `(Còn ${bookingTrip.available_seats} chỗ)`}
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {Array.from(
                      {
                        length: Math.max(
                          1,
                          Math.min(6, quoteData ? quoteData.available_seats_on_segment : bookingTrip.available_seats)
                        ),
                      },
                      (_, i) => i + 1
                    ).map((n) => {
                      const active = Number(seatsBooked) === n;
                      return (
                        <motion.button
                          key={n}
                          type="button"
                          whileTap={IOS_SEAT_TAP}
                          transition={IOS_BOUNCY_SPRING}
                          onClick={() => setSeatsBooked(n)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                            active
                              ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                              : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                          }`}
                        >
                          {n} người
                        </motion.button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Hộp báo giá tự động theo số km thực tế của chặng khách đi */}
              {quoteError ? (
                <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-600 dark:text-rose-300 font-medium">
                  {quoteError}
                </div>
              ) : quoteData ? (
                <div className="px-4 py-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span>Quãng đường chặng của bạn:</span>
                    <strong className="text-slate-900 dark:text-white">
                      {quoteData.segment_km} km / {quoteData.trip_km} km toàn tuyến
                    </strong>
                  </div>
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span>Chỗ trống trên đoạn đường này:</span>
                    <strong className={quoteData.can_book_segment ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"}>
                      {quoteData.available_seats_on_segment} chỗ
                    </strong>
                  </div>
                  <div className="pt-1.5 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-slate-700 dark:text-slate-200 block">
                        Cước chuyến của bạn ({bookingMode === "CHARTER" ? "Bao nguyên chuyến" : `${seatsBooked} người`})
                      </span>
                      {quoteData.saved_vs_full_route > 0 && (
                        <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                          Tiết kiệm {quoteData.saved_vs_full_route.toLocaleString("vi-VN")}đ so với giá đi trọn tuyến!
                        </span>
                      )}
                    </div>
                    <span className="text-lg font-extrabold text-amber-600 dark:text-amber-400">
                      {quoteData.total_price.toLocaleString("vi-VN")}đ
                    </span>
                  </div>
                </div>
              ) : null}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Lời nhắn cho tài xế
                </label>
                <input
                  type="text"
                  value={pickupNote}
                  onChange={(e) => setPickupNote(e.target.value)}
                  placeholder="Ví dụ: Em chờ ở cổng chính..."
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBookingTrip(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={submitting || Boolean(quoteError) || (quoteData && !quoteData.can_book_segment)}
                  className={`px-5 py-2.5 rounded-xl text-white text-xs font-bold disabled:opacity-50 ${accentBtn}`}
                >
                  {submitting ? "Đang gửi..." : "Xác nhận đặt chuyến"}
                </button>
              </div>
            </form>
          </div>
        )}
      </IosBottomSheet>
    </div>
  );
}
