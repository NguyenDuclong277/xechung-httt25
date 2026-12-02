import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import apiClient, { formatDuration, formatTimeVN, PRESET_LOCATIONS } from "../api/client";
import { useAuth } from "../context/AuthContext";
import RouteMap from "../components/RouteMap";
import PlaceSearchInput from "../components/PlaceSearchInput";
import { Car, PlusCircle, Trash2, ChevronDown, ChevronUp, Navigation, Clock } from "lucide-react";

const toLocalInput = (dateObj) => {
  const local = new Date(dateObj.getTime() - dateObj.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};

export default function PostTripPage() {
  const navigate = useNavigate();
  const { activeRole, showToast } = useAuth();
  const isDriverMode = activeRole === "driver";

  const [vehicles, setVehicles] = useState([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState("");
  const [origin, setOrigin] = useState(PRESET_LOCATIONS[3]);
  const [dest, setDest] = useState(PRESET_LOCATIONS[0]);
  const [clickTarget, setClickTarget] = useState("origin");

  const [departureTime, setDepartureTime] = useState(() => toLocalInput(new Date(Date.now() + 2 * 3600000)));
  const [totalSeats, setTotalSeats] = useState(3);
  const [pricePerSeat, setPricePerSeat] = useState(35000);
  const [autoAccept, setAutoAccept] = useState(false);
  const [notes, setNotes] = useState("Đón đúng giờ, chia sẻ chi phí xăng xe.");
  const [submittingTrip, setSubmittingTrip] = useState(false);

  const [previewData, setPreviewData] = useState(null);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);
  const [showSteps, setShowSteps] = useState(false);
  const reverseTimerRef = useRef(null);
  const reverseAbortRef = useRef(null);

  const [showVehicleForm, setShowVehicleForm] = useState(false);
  const [licensePlate, setLicensePlate] = useState("");
  const [brand, setBrand] = useState("VinFast");
  const [model, setModel] = useState("VF6 Plus");
  const [color, setColor] = useState("Trắng");
  const [seatCapacity, setSeatCapacity] = useState(5);

  useEffect(() => {
    apiClient.get("/api/vehicles/my").then((res) => {
      setVehicles(res.data);
      if (res.data.length > 0) setSelectedVehicleId(res.data[0].id);
      else setShowVehicleForm(true);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!origin || !dest) return;
    const timer = setTimeout(async () => {
      try {
        const res = await apiClient.post("/api/routes/preview", {
          origin: { lat: origin.lat, lng: origin.lng },
          dest: { lat: dest.lat, lng: dest.lng },
          departure_time: departureTime ? new Date(departureTime).toISOString() : undefined,
        });
        setPreviewData(res.data);
        setSelectedRouteIndex(0);
      } catch {}
    }, 300);
    return () => clearTimeout(timer);
  }, [origin.lat, origin.lng, dest.lat, dest.lng, departureTime]);

  const handleMapClick = (lat, lng) => {
    const rLat = Number(lat.toFixed(5));
    const rLng = Number(lng.toFixed(5));
    const target = clickTarget;
    const tempLabel = `Vị trí đã chọn (${rLat.toFixed(4)}, ${rLng.toFixed(4)})`;

    if (target === "origin") setOrigin({ label: tempLabel, lat: rLat, lng: rLng });
    else setDest({ label: tempLabel, lat: rLat, lng: rLng });

    if (reverseTimerRef.current) clearTimeout(reverseTimerRef.current);
    if (reverseAbortRef.current) reverseAbortRef.current.abort();

    reverseTimerRef.current = setTimeout(async () => {
      const controller = new AbortController();
      reverseAbortRef.current = controller;
      try {
        const res = await apiClient.get("/api/places/reverse", {
          params: { lat: rLat, lng: rLng },
          signal: controller.signal,
        });
        if (res.data?.label) {
          if (target === "origin") setOrigin((cur) => (cur.lat === rLat && cur.lng === rLng ? { ...cur, label: res.data.label } : cur));
          else setDest((cur) => (cur.lat === rLat && cur.lng === rLng ? { ...cur, label: res.data.label } : cur));
        }
      } catch {}
    }, 450);
  };

  const handleCreateVehicle = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post("/api/vehicles", {
        license_plate: licensePlate, brand, model, color, seat_capacity: Number(seatCapacity),
      });
      setVehicles((prev) => [...prev, res.data]);
      setSelectedVehicleId(res.data.id);
      setShowVehicleForm(false);
      setLicensePlate("");
      showToast("Đã thêm phương tiện", `${res.data.brand} ${res.data.model} (${res.data.license_plate})`, "success");
    } catch (err) {
      showToast("Chưa thể thêm xe", err.response?.data?.detail || "", "error");
    }
  };

  const handleDeleteVehicle = async (id) => {
    try {
      await apiClient.delete(`/api/vehicles/${id}`);
      setVehicles((prev) => prev.filter((v) => v.id !== id));
      showToast("Đã xóa phương tiện", "", "success");
    } catch (err) {
      showToast("Không thể xóa xe", err.response?.data?.detail || "", "error");
    }
  };

  const handleCreateTrip = async (e) => {
    e.preventDefault();
    if (!selectedVehicleId) {
      showToast("Chưa chọn xe", "Vui lòng thêm hoặc chọn xe trước khi đăng chuyến.", "error");
      return;
    }
    setSubmittingTrip(true);
    try {
      await apiClient.post("/api/trips", {
        vehicle_id: Number(selectedVehicleId),
        origin_name: origin.label, origin_lat: origin.lat, origin_lng: origin.lng,
        dest_name: dest.label, dest_lat: dest.lat, dest_lng: dest.lng,
        departure_time: new Date(departureTime).toISOString(),
        total_seats: Number(totalSeats),
        price_per_seat: Number(pricePerSeat),
        notes,
        route_index: selectedRouteIndex,
        auto_accept: autoAccept,
      });
      showToast("Đăng chuyến thành công!", "Chuyến xe của bạn đã sẵn sàng đón khách.", "success");
      setTimeout(() => navigate("/bookings"), 700);
    } catch (err) {
      showToast("Không thể đăng chuyến", err.response?.data?.detail || "", "error");
    } finally {
      setSubmittingTrip(false);
    }
  };

  const setQuickTime = (mode) => {
    const now = new Date();
    if (mode === "1h") {
      setDepartureTime(toLocalInput(new Date(now.getTime() + 3600000)));
    } else if (mode === "evening") {
      const d = new Date();
      d.setHours(17, 30, 0, 0);
      if (d.getTime() < now.getTime() + 1800000) d.setDate(d.getDate() + 1);
      setDepartureTime(toLocalInput(d));
    } else {
      const d = new Date();
      d.setDate(d.getDate() + 1);
      d.setHours(7, 30, 0, 0);
      setDepartureTime(toLocalInput(d));
    }
  };

  const chosenVehicle = vehicles.find((v) => v.id === Number(selectedVehicleId));
  const chosenRoute = previewData?.routes?.[selectedRouteIndex];
  const suggestedPrice = chosenRoute ? Math.max(15000, Math.round((chosenRoute.distance_m / 1000 * 2500) / 5000) * 5000) : 35000;
  const accentBtn = isDriverMode ? "bg-amber-500 hover:bg-amber-600 shadow-amber-500/25" : "bg-blue-600 hover:bg-blue-700 shadow-blue-500/25";

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-5">
          {/* Bước 1: Chọn phương tiện */}
          <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-6 shadow-sm border border-slate-100 dark:border-slate-700/70">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-amber-500 text-white text-xs font-extrabold flex items-center justify-center">1</span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">Chọn xe của bạn</h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Số ghế chia sẻ tối đa đã trừ 1 chỗ ngồi của tài xế</p>
                </div>
              </div>
              <button
                type="button" onClick={() => setShowVehicleForm(!showVehicleForm)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold"
              >
                <PlusCircle className="w-4 h-4" />
                <span>{showVehicleForm ? "Đóng" : "Thêm xe"}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {vehicles.map((v) => (
                <div
                  key={v.id} onClick={() => setSelectedVehicleId(v.id)}
                  className={`p-3.5 rounded-2xl border cursor-pointer transition relative ${
                    Number(selectedVehicleId) === v.id
                      ? "border-amber-500 bg-amber-50/50 dark:bg-amber-500/10 ring-2 ring-amber-500/20"
                      : "border-slate-200 dark:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Car className="w-4 h-4 text-amber-500" /> {v.brand} {v.model}
                    </span>
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-lg bg-slate-900 text-white">{v.license_plate}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                    {v.color} · Tối đa <strong>{v.max_shared_seats} ghế khách</strong>
                  </p>
                  <button
                    type="button" onClick={(e) => { e.stopPropagation(); handleDeleteVehicle(v.id); }}
                    className="absolute bottom-3 right-3 text-slate-400 hover:text-rose-500" title="Xóa xe"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {showVehicleForm && (
              <form onSubmit={handleCreateVehicle} className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input type="text" required value={licensePlate} onChange={(e) => setLicensePlate(e.target.value)} placeholder="Biển số (VD: 51K-123.45)" className="px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]" />
                <input type="text" required value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Hãng xe" className="px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]" />
                <input type="text" required value={model} onChange={(e) => setModel(e.target.value)} placeholder="Dòng xe" className="px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]" />
                <input type="text" required value={color} onChange={(e) => setColor(e.target.value)} placeholder="Màu sắc" className="px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]" />
                <input type="number" min={2} max={33} required value={seatCapacity} onChange={(e) => setSeatCapacity(e.target.value)} placeholder="Tổng chỗ (Tối đa 33)" className="px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]" />
                <button type="submit" className="py-2 px-4 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-bold">Lưu xe</button>
              </form>
            )}
          </div>

          {/* Bước 2 & 3: Lộ trình + Thời gian & Chi phí */}
          <form onSubmit={handleCreateTrip} className="space-y-5">
            <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-6 shadow-sm border border-slate-100 dark:border-slate-700/70 space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-amber-500 text-white text-xs font-extrabold flex items-center justify-center">2</span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">Điểm đi & Điểm đến</h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Nhập địa chỉ hoặc chạm lên bản đồ để chọn vị trí</p>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-1">Xuất phát từ</label>
                <PlaceSearchInput valueLabel={origin.label} onSelect={(p) => p && setOrigin(p)} showGps />
              </div>
              <div>
                <label className="block text-xs font-semibold text-rose-700 dark:text-rose-400 mb-1">Điểm đến</label>
                <PlaceSearchInput valueLabel={dest.label} onSelect={(p) => p && setDest(p)} accentColor="rose" />
              </div>
            </div>

            <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-6 shadow-sm border border-slate-100 dark:border-slate-700/70 space-y-4">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-amber-500 text-white text-xs font-extrabold flex items-center justify-center">3</span>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">Thời gian, Số ghế & Chi phí chia sẻ</h2>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Giờ khởi hành</label>
                  <div className="flex gap-1.5 text-[11px]">
                    <button type="button" onClick={() => setQuickTime("1h")} className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 font-semibold">+1 giờ nữa</button>
                    <button type="button" onClick={() => setQuickTime("evening")} className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 font-semibold">17:30 chiều</button>
                    <button type="button" onClick={() => setQuickTime("morning")} className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 font-semibold">07:30 sáng mai</button>
                  </div>
                </div>
                <input type="datetime-local" required value={departureTime} onChange={(e) => setDepartureTime(e.target.value)} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Số ghế chia sẻ {chosenVehicle ? `(Tối đa ${Math.min(32, chosenVehicle.max_shared_seats)} chỗ)` : "(Tối đa 32 chỗ)"}
                  </label>
                  <input type="number" min={1} max={Math.min(32, chosenVehicle?.max_shared_seats || 32)} required value={totalSeats} onChange={(e) => setTotalSeats(e.target.value)} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]" />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Chi phí / ghế (VNĐ)</label>
                    <button type="button" onClick={() => setPricePerSeat(suggestedPrice)} className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline">
                      Gợi ý: {suggestedPrice.toLocaleString("vi-VN")}đ
                    </button>
                  </div>
                  <input type="number" min={0} step={5000} required value={pricePerSeat} onChange={(e) => setPricePerSeat(e.target.value)} className="w-full px-3.5 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]" />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={autoAccept} onChange={(e) => setAutoAccept(e.target.checked)} />
                <span>Tự động nhận khách khi còn ghế trống</span>
              </label>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Ghi chú cho hành khách</label>
                <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3.5 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]" />
              </div>

              <button
                type="submit" disabled={submittingTrip}
                className={`w-full py-3.5 px-5 rounded-2xl text-white font-bold text-sm shadow-lg transition ${accentBtn}`}
              >
                {submittingTrip ? "Đang đăng chuyến..." : "Đăng chuyến ngay"}
              </button>
            </div>
          </form>
        </div>

        {/* Bản đồ & Các tuyến đường gợi ý */}
        <div className="lg:col-span-5">
          <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-4 shadow-sm border border-slate-100 dark:border-slate-700/70 sticky top-24 space-y-3">
            <div className="flex gap-2">
              <button
                type="button" onClick={() => setClickTarget("origin")}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold border transition ${
                  clickTarget === "origin" ? "bg-emerald-600 text-white border-emerald-600" : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700"
                }`}
              >
                Chạm bản đồ chọn Điểm đi
              </button>
              <button
                type="button" onClick={() => setClickTarget("dest")}
                className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold border transition ${
                  clickTarget === "dest" ? "bg-rose-600 text-white border-rose-600" : "bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700"
                }`}
              >
                Chạm bản đồ chọn Điểm đến
              </button>
            </div>

            <RouteMap
              pickerOrigin={origin} pickerDest={dest}
              alternativeRoutes={previewData?.routes || []}
              selectedRouteIndex={selectedRouteIndex} onSelectRoute={setSelectedRouteIndex}
              onMapClick={handleMapClick} height="360px"
            />

            {previewData && (
              <div className="space-y-2">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Chọn tuyến đường ({previewData.routes.length} lộ trình gợi ý):
                </p>
                <div className="space-y-1.5">
                  {previewData.routes.map((rt, idx) => (
                    <button
                      key={idx} type="button" onClick={() => setSelectedRouteIndex(idx)}
                      className={`w-full text-left p-3 rounded-xl border text-xs transition ${
                        idx === selectedRouteIndex
                          ? "border-blue-500 bg-blue-50/70 dark:bg-blue-500/15"
                          : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold text-slate-900 dark:text-white">
                        <span>Tuyến {idx + 1}: {rt.summary}</span>
                        <span className="text-blue-600 dark:text-blue-400">{(rt.distance_m / 1000).toFixed(1)} km</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                        <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> ~{formatDuration(rt.est_duration_sec)}</span>
                        {rt.eta_at && <span>Dự kiến đến: <strong>{formatTimeVN(rt.eta_at)}</strong></span>}
                      </div>
                    </button>
                  ))}
                </div>

                {chosenRoute?.steps?.length > 0 && (
                  <div className="border-t border-slate-100 dark:border-slate-700 pt-2">
                    <button type="button" onClick={() => setShowSteps(!showSteps)} className="w-full flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200 py-1">
                      <span className="flex items-center gap-1.5"><Navigation className="w-3.5 h-3.5 text-blue-600" /> Chỉ đường chi tiết ({chosenRoute.steps.length} đoạn)</span>
                      {showSteps ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                    {showSteps && (
                      <ol className="mt-1.5 max-h-40 overflow-y-auto space-y-1 text-[11px] text-slate-600 dark:text-slate-300 pl-4 list-decimal">
                        {chosenRoute.steps.map((s, i) => (
                          <li key={i}>{s.instruction} <span className="text-slate-400">({Math.round(s.distance_m)}m)</span></li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
