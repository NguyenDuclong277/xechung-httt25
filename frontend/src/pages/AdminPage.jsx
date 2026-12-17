import { useState, useEffect } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import apiClient, { formatDateTimeVN } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { IOS_SPRING, IosBottomSheet } from "../utils/iosMotion";
import {
  ShieldCheck,
  UserCheck,
  UserX,
  Star,
  Sliders,
  Save,
  Mail,
  Phone,
  Truck,
  RefreshCw,
  CheckCircle2,
  BarChart3,
  Users,
  Navigation,
  ArrowRightLeft,
  PlusCircle,
} from "lucide-react";

const toLocalInput = (isoOrDate) => {
  const d = isoOrDate ? new Date(isoOrDate) : new Date(Date.now() + 3600000);
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
};

export default function AdminPage() {
  const { user, subscribeRealtime, showToast } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState("dispatch"); // dispatch | users | settings
  const [dispatchData, setDispatchData] = useState(null);
  const [users, setUsers] = useState([]);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);

  // Tích chọn nhiều đơn đặt chuyến để gom thành 1 chuyến điều phối mới
  const [selectedReqIds, setSelectedReqIds] = useState([]);
  const [createDispatchOpen, setCreateDispatchOpen] = useState(false);
  const [dispatchDriverId, setDispatchDriverId] = useState("");
  const [dispatchVehicleId, setDispatchVehicleId] = useState("");
  const [dispatchDepartTime, setDispatchDepartTime] = useState(() => toLocalInput());
  const [dispatchNotes, setDispatchNotes] = useState("");
  const [submittingDispatch, setSubmittingDispatch] = useState(false);

  // Modal Ghép đơn vào chuyến xe đang mở sẵn
  const [assignModalReq, setAssignModalReq] = useState(null);
  const [assignTargetTripId, setAssignTargetTripId] = useState("");

  // Modal Đổi tài xế cho chuyến xe đang mở
  const [reassignTrip, setReassignTrip] = useState(null);
  const [reassignDriverId, setReassignDriverId] = useState("");
  const [reassignVehicleId, setReassignVehicleId] = useState("");
  const [reassignReason, setReassignReason] = useState("Tài xế cũ báo bận đột xuất, điều phối xe thay thế");
  const [seedingDemo, setSeedingDemo] = useState(false);

  const isAdmin = Boolean(user && user.role === "ADMIN");

  const loadAll = async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [dRes, uRes, sRes] = await Promise.all([
        apiClient.get("/api/admin/dispatch/overview"),
        apiClient.get("/api/admin/users"),
        apiClient.get("/api/admin/settings"),
      ]);
      setDispatchData(dRes.data);
      setUsers(uRes.data);
      setSettings(sRes.data);
    } catch {
      showToast("Không thể tải dữ liệu quản trị", "", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      loadAll();
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    return subscribeRealtime((evt) => {
      if (evt.type === "notification" || evt.type === "trip_eta_update") {
        apiClient
          .get("/api/admin/dispatch/overview")
          .then((res) => setDispatchData(res.data))
          .catch(() => {});
      }
    });
  }, [isAdmin, subscribeRealtime]);

  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

  const driversList = dispatchData?.drivers || [];
  const pendingRequests = dispatchData?.pending_requests || [];
  const activeTrips = dispatchData?.active_trips || [];

  const toggleReqSelect = (reqId) => {
    setSelectedReqIds((prev) =>
      prev.includes(reqId) ? prev.filter((id) => id !== reqId) : [...prev, reqId]
    );
  };

  const openCreateDispatchModal = (initialReqIds = null) => {
    const ids = initialReqIds || selectedReqIds;
    if (!ids || ids.length === 0) {
      showToast("Chưa chọn đơn", "Hãy tích chọn ít nhất 1 đơn đặt chuyến cần điều phối.", "info");
      return;
    }
    setSelectedReqIds(ids);
    const firstReq = pendingRequests.find((r) => r.id === ids[0]);
    if (firstReq?.depart_from) {
      setDispatchDepartTime(toLocalInput(firstReq.depart_from));
    }
    const availDriver = driversList.find((d) => d.live_state === "AVAILABLE") || driversList[0];
    if (availDriver) {
      setDispatchDriverId(String(availDriver.id));
      setDispatchVehicleId(String(availDriver.vehicles?.[0]?.id || ""));
    }
    setDispatchNotes("");
    setCreateDispatchOpen(true);
  };

  const handleSelectDispatchDriver = (drvId) => {
    setDispatchDriverId(drvId);
    const drv = driversList.find((d) => String(d.id) === String(drvId));
    setDispatchVehicleId(String(drv?.vehicles?.[0]?.id || ""));
  };

  const submitCreateDispatchTrip = async (e) => {
    e.preventDefault();
    if (!dispatchDriverId || !dispatchVehicleId) {
      showToast("Thiếu thông tin", "Vui lòng chọn Tài xế và Phương tiện.", "error");
      return;
    }
    setSubmittingDispatch(true);
    try {
      const res = await apiClient.post("/api/admin/dispatch/create-trip", {
        request_ids: selectedReqIds,
        driver_id: Number(dispatchDriverId),
        vehicle_id: Number(dispatchVehicleId),
        departure_time: new Date(dispatchDepartTime).toISOString(),
        notes: dispatchNotes || undefined,
      });
      showToast(
        `Đã điều phối chuyến #${res.data.trip_id}!`,
        `Đã ghép ${res.data.bookings_created} đơn khách và thông báo trực tiếp tới tài xế.`,
        "success"
      );
      setCreateDispatchOpen(false);
      setSelectedReqIds([]);
      loadAll();
    } catch (err) {
      showToast("Không thể điều phối", err.response?.data?.detail || "", "error");
    } finally {
      setSubmittingDispatch(false);
    }
  };

  const openAssignToTripModal = (req) => {
    setAssignModalReq(req);
    const firstSuggested = req.suggested_trips?.[0]?.trip_id || activeTrips.find((t) => t.status === "OPEN")?.id || "";
    setAssignTargetTripId(String(firstSuggested));
  };

  const submitAssignRequestToTrip = async (e) => {
    e.preventDefault();
    if (!assignModalReq || !assignTargetTripId) return;
    setSubmittingDispatch(true);
    try {
      const res = await apiClient.post("/api/admin/dispatch/assign-request", {
        request_id: assignModalReq.id,
        trip_id: Number(assignTargetTripId),
      });
      showToast(
        `Đã ghép khách vào chuyến #${res.data.trip_id}`,
        `Cước tính theo chặng ${res.data.segment_km} km: ${Number(res.data.total_price).toLocaleString("vi-VN")}đ.`,
        "success"
      );
      setAssignModalReq(null);
      setSelectedReqIds((prev) => prev.filter((id) => id !== assignModalReq.id));
      loadAll();
    } catch (err) {
      showToast("Chưa thể ghép vào chuyến", err.response?.data?.detail || "", "error");
    } finally {
      setSubmittingDispatch(false);
    }
  };

  const openReassignModal = (trip) => {
    setReassignTrip(trip);
    const candidate =
      driversList.find((d) => d.id !== trip.driver_id && d.live_state === "AVAILABLE") ||
      driversList.find((d) => d.id !== trip.driver_id);
    if (candidate) {
      setReassignDriverId(String(candidate.id));
      setReassignVehicleId(String(candidate.vehicles?.[0]?.id || ""));
    } else {
      setReassignDriverId("");
      setReassignVehicleId("");
    }
    setReassignReason("Tài xế cũ báo bận đột xuất, điều phối xe thay thế");
  };

  const handleSelectReassignDriver = (drvId) => {
    setReassignDriverId(drvId);
    const drv = driversList.find((d) => String(d.id) === String(drvId));
    setReassignVehicleId(String(drv?.vehicles?.[0]?.id || ""));
  };

  const submitReassignDriver = async (e) => {
    e.preventDefault();
    if (!reassignTrip || !reassignDriverId || !reassignVehicleId) return;
    setSubmittingDispatch(true);
    try {
      await apiClient.post(`/api/admin/dispatch/trips/${reassignTrip.id}/reassign`, {
        driver_id: Number(reassignDriverId),
        vehicle_id: Number(reassignVehicleId),
        reason: reassignReason,
      });
      showToast("Đã đổi tài xế thành công!", "Tài xế mới và toàn bộ hành khách đã nhận thông báo.", "success");
      setReassignTrip(null);
      loadAll();
    } catch (err) {
      showToast("Không thể đổi tài xế", err.response?.data?.detail || "", "error");
    } finally {
      setSubmittingDispatch(false);
    }
  };

  const toggleVehicleVerify = async (vehicleId) => {
    try {
      await apiClient.put(`/api/admin/vehicles/${vehicleId}/verify`);
      showToast("Đã cập nhật trạng thái xác minh phương tiện", "", "success");
      loadAll();
    } catch (err) {
      showToast("Lỗi xác minh xe", err.response?.data?.detail || "", "error");
    }
  };

  const toggleUserStatus = async (userId) => {
    try {
      const res = await apiClient.put(`/api/admin/users/${userId}/toggle-active`);
      const updated = res.data;
      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
      showToast(
        updated.is_active
          ? `Đã mở khóa tài khoản ${updated.full_name}`
          : `Đã khóa tài khoản ${updated.full_name}`,
        updated.is_active
          ? "Người dùng đã có thể đăng nhập trở lại."
          : "Phiên đăng nhập hiện tại của người dùng đã bị thu hồi.",
        "success"
      );
    } catch (err) {
      showToast("Không thể cập nhật", err.response?.data?.detail || "", "error");
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    const payload = {};
    for (const [k, meta] of Object.entries(settings)) {
      const raw = String(meta.value ?? "").trim();
      if (raw === "" || !Number.isFinite(Number(raw))) {
        showToast("Tham số chưa hợp lệ", `Vui lòng nhập số hợp lệ cho "${meta.label || k}".`, "error");
        return;
      }
      payload[k] = Number(raw);
    }
    try {
      const res = await apiClient.put("/api/admin/settings", payload);
      setSettings(res.data);
      showToast("Đã lưu tham số cấu hình & bảng giá", "", "success");
    } catch (err) {
      showToast("Không thể lưu", err.response?.data?.detail || "", "error");
    }
  };

  const handleResetDemoData = async () => {
    setSeedingDemo(true);
    try {
      const res = await apiClient.post("/api/admin/demo/reset");
      const s = res.data || {};
      showToast(
        "Đã làm mới toàn bộ dữ liệu mẫu Demo!",
        `${s.trips_in_progress || 0} chuyến đang chạy · ${s.trips_open || 0} chuyến mở · ${s.ride_requests_open || 0} đơn chờ điều phối.`,
        "success"
      );
      loadAll();
    } catch (err) {
      showToast("Không thể làm mới dữ liệu Demo", err.response?.data?.detail || "", "error");
    } finally {
      setSeedingDemo(false);
    }
  };

  const selectedDispatchDriverObj = driversList.find((d) => String(d.id) === String(dispatchDriverId));
  const selectedReassignDriverObj = driversList.find((d) => String(d.id) === String(reassignDriverId));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6">
      {/* Thanh tiêu đề & Chuyển đổi 3 phân khu Quản trị */}
      <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-100 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0" />
            <span>Trung tâm Điều hành, Điều phối Tài xế & Quản trị Hệ thống</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Gom đơn khách cùng chiều giao tài xế, tái điều phối khi gặp sự cố, quản lý thành viên và cấu hình bảng giá theo km
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs font-bold">
            {[
              { k: "dispatch", label: "Điều phối Tài xế", icon: Truck, badge: pendingRequests.length || null },
              { k: "users", label: `Tài khoản (${users.length})`, icon: Users },
              { k: "settings", label: "Bảng giá & Tham số", icon: Sliders },
            ].map((tb) => {
              const Icon = tb.icon;
              const active = activeTab === tb.k;
              return (
                <button
                  key={tb.k}
                  type="button"
                  onClick={() => setActiveTab(tb.k)}
                  className="relative px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition"
                >
                  {active && (
                    <motion.div
                      layoutId="admin-main-tab-pill"
                      transition={IOS_SPRING}
                      className="absolute inset-0 rounded-lg bg-blue-600 shadow-sm"
                    />
                  )}
                  <span
                    className={`relative z-10 flex items-center gap-1.5 ${
                      active ? "text-white" : "text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tb.label}</span>
                    {tb.badge && (
                      <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-rose-500 text-white">
                        {tb.badge}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={handleResetDemoData}
            disabled={seedingDemo}
            className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-50"
            title="Khôi phục và cập nhật mốc thời gian mới nhất cho toàn bộ dữ liệu mẫu thuyết trình"
          >
            <PlusCircle className={`w-3.5 h-3.5 ${seedingDemo ? "animate-spin" : ""}`} />
            <span>{seedingDemo ? "Đang tạo mẫu..." : "Làm mới dữ liệu Demo"}</span>
          </button>
          <button
            type="button"
            onClick={loadAll}
            className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300"
            title="Làm mới dữ liệu"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {activeTab === "dispatch" && (
        <div className="space-y-6">
          {/* 4 Thẻ tổng quan điều phối tức thời */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-4 shadow-sm border border-slate-100 dark:border-slate-700/70">
              <span className="text-xs font-semibold text-slate-500">Đơn khách chờ điều phối</span>
              <p className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-1">
                {dispatchData?.summary?.pending_requests_count ?? 0} đơn
              </p>
            </div>
            <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-4 shadow-sm border border-slate-100 dark:border-slate-700/70">
              <span className="text-xs font-semibold text-slate-500">Tài xế đang rảnh</span>
              <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
                {dispatchData?.summary?.available_drivers_count ?? 0} tài xế
              </p>
            </div>
            <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-4 shadow-sm border border-slate-100 dark:border-slate-700/70">
              <span className="text-xs font-semibold text-slate-500">Tài xế đang trên đường</span>
              <p className="text-2xl font-extrabold text-blue-600 dark:text-blue-400 mt-1">
                {dispatchData?.summary?.on_trip_drivers_count ?? 0} tài xế
              </p>
            </div>
            <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-4 shadow-sm border border-slate-100 dark:border-slate-700/70">
              <span className="text-xs font-semibold text-slate-500">Chuyến xe đang hoạt động</span>
              <p className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-1">
                {dispatchData?.summary?.active_trips_count ?? 0} chuyến
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* CỘT TRÁI (7/12): ĐƠN ĐẶT CHUYẾN CỦA KHÁCH ĐANG CHỜ ĐIỀU PHỐI */}
            <div className="lg:col-span-7 bg-white dark:bg-[#1E293B] rounded-2xl p-5 shadow-sm border border-slate-100 dark:border-slate-700/70 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                    1. Đơn đặt chuyến của khách chờ điều phối ({pendingRequests.length})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Tích chọn nhiều đơn cùng chiều để gom thành 1 chuyến mới hoặc ghép thẳng vào chuyến xe đang mở
                  </p>
                </div>

                {selectedReqIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openCreateDispatchModal()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm"
                  >
                    <PlusCircle className="w-4 h-4" />
                    Gom {selectedReqIds.length} đơn & Giao Tài xế
                  </button>
                )}
              </div>

              {pendingRequests.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-700 rounded-2xl">
                  Hiện tất cả đơn đặt chuyến của hành khách đều đã được điều phối xong.
                </div>
              ) : (
                <div className="space-y-3">
                  {pendingRequests.map((rr) => {
                    const checked = selectedReqIds.includes(rr.id);
                    return (
                      <div
                        key={rr.id}
                        className={`p-4 rounded-2xl border transition text-xs space-y-2.5 ${
                          checked
                            ? "border-blue-500 bg-blue-50/40 dark:bg-blue-900/15"
                            : "border-slate-200/80 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <label className="flex items-center gap-2.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleReqSelect(rr.id)}
                              className="w-4 h-4 rounded text-blue-600"
                            />
                            <div>
                              <span className="font-bold text-sm text-slate-900 dark:text-white">
                                #{rr.id} · {rr.passenger_name}
                              </span>
                              <span className="ml-2 text-slate-500">{rr.passenger_phone}</span>
                            </div>
                          </label>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2.5 py-0.5 rounded-full font-bold ${
                                rr.booking_mode === "CHARTER"
                                  ? "bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300"
                                  : "bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300"
                              }`}
                            >
                              {rr.booking_mode === "CHARTER" ? "Bao nguyên chuyến" : `Đi ghép · ${rr.seats} người`}
                            </span>
                            {rr.distance_km > 0 && (
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-extrabold">
                                {rr.distance_km} km · {Number(rr.estimated_price || 0).toLocaleString("vi-VN")}đ
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="pl-6 space-y-1 text-slate-700 dark:text-slate-200">
                          <p>
                            <strong>Đón:</strong> {rr.origin_name}
                          </p>
                          <p>
                            <strong>Trả:</strong> {rr.dest_name}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400">
                            Khung giờ khách cần: {formatDateTimeVN(rr.depart_from)} → {formatDateTimeVN(rr.depart_to)}
                          </p>
                          {rr.note && <p className="italic text-slate-500">Ghi chú: "{rr.note}"</p>}
                        </div>

                        <div className="pl-6 pt-1 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] text-slate-500">
                            {rr.suggested_trips?.length > 0
                              ? `Gợi ý: có ${rr.suggested_trips.length} chuyến đang mở khớp lộ trình này`
                              : "Chưa có chuyến mở khớp sẵn — nên tạo chuyến mới & giao tài xế rảnh"}
                          </span>

                          <div className="flex flex-wrap gap-2">
                            {activeTrips.some((t) => t.status === "OPEN" || t.status === "FULL") && (
                              <button
                                type="button"
                                onClick={() => openAssignToTripModal(rr)}
                                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                              >
                                Ghép vào chuyến có sẵn
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openCreateDispatchModal([rr.id])}
                              className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold"
                            >
                              Chỉ định Tài xế chạy
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* CỘT PHẢI (5/12): ĐỘI NGŨ TÀI XẾ & TRẠNG THÁI SẴN SÀNG */}
            <div className="lg:col-span-5 bg-white dark:bg-[#1E293B] rounded-2xl p-5 shadow-sm border border-slate-100 dark:border-slate-700/70 space-y-4">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  2. Đội ngũ Tài xế & Phương tiện ({driversList.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Theo dõi trạng thái rảnh/bận thực tế, xác minh xe và bấm xem thống kê chi tiết từng tài xế
                </p>
              </div>

              <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                {driversList.map((d) => {
                  const stateBadge =
                    d.live_state === "ON_TRIP"
                      ? { text: "Đang chạy trên đường", cls: "bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300" }
                      : d.live_state === "BUSY"
                      ? { text: "Tạm nghỉ", cls: "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300" }
                      : { text: "Sẵn sàng nhận chuyến", cls: "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300" };

                  return (
                    <div
                      key={d.id}
                      className="p-3.5 rounded-2xl border border-slate-200/70 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 text-xs space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                            <span>{d.full_name}</span>
                            {d.rating_count > 0 && (
                              <span className="text-amber-500 inline-flex items-center text-xs">
                                <Star className="w-3.5 h-3.5 fill-amber-400 mr-0.5" />
                                {d.rating_avg}
                              </span>
                            )}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400">{d.phone} · {d.active_trips_count} chuyến đang mở</p>
                        </div>
                        <span className={`px-2.5 py-0.5 rounded-full font-bold text-[11px] shrink-0 ${stateBadge.cls}`}>
                          {stateBadge.text}
                        </span>
                      </div>

                      <div className="space-y-1">
                        {d.vehicles.map((v) => (
                          <div
                            key={v.id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900/60 border border-slate-100 dark:border-slate-700/70"
                          >
                            <span className="font-medium text-slate-700 dark:text-slate-200">
                              {v.brand} {v.model} · <strong>{v.license_plate}</strong> ({v.max_shared_seats} ghế khách)
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleVehicleVerify(v.id)}
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                                v.is_verified
                                  ? "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300"
                              }`}
                            >
                              {v.is_verified ? "Đã xác minh" : "Bấm xác minh"}
                            </button>
                          </div>
                        ))}
                      </div>

                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          onClick={() => navigate(`/reports?driver_id=${d.id}`)}
                          className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-bold hover:underline"
                        >
                          <BarChart3 className="w-3.5 h-3.5" /> Xem thống kê chi tiết tài xế này
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* KHỐI 3: GIÁM SÁT CHUYẾN ĐANG HOẠT ĐỘNG & ĐỔI TÀI XẾ KHI SỰ CỐ */}
          <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-5 shadow-sm border border-slate-100 dark:border-slate-700/70 space-y-4">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                3. Giám sát Chuyến xe đang hoạt động & Tái điều phối ({activeTrips.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Xem lộ trình chặng và giá riêng của từng hành khách trên mỗi chuyến; hỗ trợ Đổi tài xế ngay khi xe gặp sự cố
              </p>
            </div>

            {activeTrips.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">Hiện không có chuyến xe nào đang mở hoặc đang chạy.</p>
            ) : (
              <div className="space-y-3">
                {activeTrips.map((t) => (
                  <div
                    key={t.id}
                    className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-800/30 text-xs space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-sm text-slate-900 dark:text-white">
                          Chuyến #{t.id}: {t.origin_name.split(",")[0]} → {t.dest_name.split(",")[0]} ({t.distance_km} km)
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full font-bold ${
                            t.is_dispatched
                              ? "bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300"
                              : "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300"
                          }`}
                        >
                          {t.is_dispatched ? "Admin điều phối" : "Tài xế tự đăng"}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-bold">
                          {t.status === "IN_PROGRESS" ? "Đang chạy" : `Còn ${t.available_seats}/${t.total_seats} chỗ`}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-slate-500">{formatDateTimeVN(t.departure_time)}</span>
                        {(t.status === "OPEN" || t.status === "FULL") && (
                          <button
                            type="button"
                            onClick={() => openReassignModal(t)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold shadow-sm"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" /> Đổi tài xế
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-slate-600 dark:text-slate-300">
                      Tài xế phụ trách: <strong>{t.driver_name}</strong> ({t.driver_phone}) · Xe: <strong>{t.vehicle_label}</strong>
                    </p>

                    {t.bookings?.length > 0 && (
                      <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 space-y-1">
                        <p className="font-bold text-slate-500 uppercase text-[10px]">Hành khách & Giá từng chặng trên chuyến:</p>
                        {t.bookings.map((b) => (
                          <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 pl-2 text-slate-700 dark:text-slate-200">
                            <span>
                              • <strong>{b.passenger_name}</strong> ({b.booking_mode === "CHARTER" ? "Bao chuyến" : `${b.seats_booked} người`}):{" "}
                              {b.pickup_name.split(",")[0]} → {b.dropoff_name.split(",")[0]} ({b.segment_km} km)
                            </span>
                            <span className="font-bold text-emerald-600 dark:text-emerald-400">
                              {Number(b.total_price).toLocaleString("vi-VN")}đ ({b.status === "CONFIRMED" ? "Đã giữ chỗ" : "Chờ duyệt"})
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "users" && (
        <div className="bg-white dark:bg-[#1E293B] rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700/70 overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">Đang tải danh sách tài khoản...</div>
          ) : (
            <>
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-700/60">
                {users.map((u) => (
                  <div key={u.id} className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">{u.full_name}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              u.role === "ADMIN"
                                ? "bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300"
                                : "bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300"
                            }`}
                          >
                            {u.role === "ADMIN" ? "Quản trị" : "Thành viên"}
                          </span>
                        </div>
                        <p className="text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-1">
                          <Mail className="w-3 h-3" /> {u.email}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                          <Phone className="w-3 h-3" /> {u.phone}
                        </p>
                      </div>

                      <div className="text-right space-y-1.5 shrink-0">
                        <div>
                          {u.is_active ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold text-[11px]">
                              <UserCheck className="w-3 h-3" /> Hoạt động
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-500/15 text-rose-500 font-bold text-[11px]">
                              <UserX className="w-3 h-3" /> Đã khóa
                            </span>
                          )}
                        </div>
                        {u.role !== "ADMIN" && (
                          <div className="flex gap-1.5 justify-end">
                            <button
                              type="button"
                              onClick={() => navigate(`/reports?driver_id=${u.id}`)}
                              className="px-2.5 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-300 font-bold text-xs"
                            >
                              Thống kê
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleUserStatus(u.id)}
                              className={`px-3 py-1.5 rounded-xl font-bold text-xs shadow-sm ${
                                u.is_active
                                  ? "bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300"
                                  : "bg-emerald-600 text-white"
                              }`}
                            >
                              {u.is_active ? "Khóa" : "Mở khóa"}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-100 dark:border-slate-700 text-slate-500 dark:text-slate-400 uppercase">
                      <th className="py-3 px-4">ID</th>
                      <th className="py-3 px-4">Họ và Tên</th>
                      <th className="py-3 px-4">Liên hệ</th>
                      <th className="py-3 px-4">Phân cấp</th>
                      <th className="py-3 px-4">Uy tín (TX / KH)</th>
                      <th className="py-3 px-4">Trạng thái</th>
                      <th className="py-3 px-4 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-bold">#{u.id}</td>
                        <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">{u.full_name}</td>
                        <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                          {u.email} · {u.phone}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full font-bold ${
                              u.role === "ADMIN"
                                ? "bg-purple-100 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300"
                                : "bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300"
                            }`}
                          >
                            {u.role === "ADMIN" ? "Quản trị viên" : "Khách hàng / Tài xế"}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-semibold text-amber-500">
                          {u.rating_count > 0 || u.pax_rating_count > 0 ? (
                            <span>
                              <Star className="w-3.5 h-3.5 fill-amber-400 inline mr-1" />
                              {u.rating_count > 0 ? `${u.rating_avg}★` : "--"} /{" "}
                              {u.pax_rating_count > 0 ? `${u.pax_rating_avg}★` : "--"}
                            </span>
                          ) : (
                            <span className="text-slate-400 font-normal">Chưa có đánh giá</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {u.is_active ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                              <UserCheck className="w-3.5 h-3.5" /> Hoạt động
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-rose-500 font-semibold">
                              <UserX className="w-3.5 h-3.5" /> Đã khóa
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {u.role !== "ADMIN" && (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => navigate(`/reports?driver_id=${u.id}`)}
                                className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-300 font-bold hover:bg-blue-100 transition"
                              >
                                Xem chi tiết
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleUserStatus(u.id)}
                                className={`px-3.5 py-1.5 rounded-xl font-bold transition ${
                                  u.is_active
                                    ? "bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 hover:bg-rose-100"
                                    : "bg-emerald-600 text-white hover:bg-emerald-700"
                                }`}
                              >
                                {u.is_active ? "Khóa" : "Mở khóa"}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {activeTab === "settings" && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white dark:bg-[#1E293B] rounded-2xl p-4 sm:p-6 shadow-sm border border-slate-100 dark:border-slate-700/70 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-blue-600" />
              <span>Tham số vận hành & Bảng giá cước theo chặng km</span>
            </h2>
            <button
              type="submit"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm"
            >
              <Save className="w-4 h-4" /> Lưu cấu hình
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {Object.entries(settings).map(([key, meta]) => (
              <div
                key={key}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40"
              >
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {meta.label} ({meta.unit})
                </label>
                <input
                  type="number"
                  step="any"
                  min={meta.min}
                  max={meta.max}
                  value={meta.value}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      [key]: { ...prev[key], value: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-[#0F172A]"
                />
              </div>
            ))}
          </div>
        </form>
      )}

      {/* MODAL 1: GOM ĐƠN & CHỈ ĐỊNH TÀI XẾ CHẠY CHUYẾN MỚI */}
      <IosBottomSheet
        open={createDispatchOpen}
        onClose={() => setCreateDispatchOpen(false)}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={submitCreateDispatchTrip} className="space-y-4 text-xs">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Navigation className="w-4 h-4 text-blue-600" />
              <span>Điều phối Tài xế nhận {selectedReqIds.length} đơn đặt chuyến</span>
            </h3>
            <p className="text-slate-500 mt-0.5">
              Hệ thống tự tạo chuyến đi, tính cước riêng theo số km từng khách và gửi lệnh điều phối tới tài xế.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 space-y-1 max-h-36 overflow-y-auto">
            {pendingRequests
              .filter((r) => selectedReqIds.includes(r.id))
              .map((r) => (
                <p key={r.id} className="text-slate-700 dark:text-slate-200">
                  • <strong>{r.passenger_name}</strong>: {r.origin_name.split(",")[0]} → {r.dest_name.split(",")[0]} (
                  {r.distance_km} km · {r.booking_mode === "CHARTER" ? "Bao chuyến" : `${r.seats} người`})
                </p>
              ))}
          </div>

          <div>
            <label className="block font-semibold mb-1">Chọn Tài xế thực hiện</label>
            <select
              value={dispatchDriverId}
              onChange={(e) => handleSelectDispatchDriver(e.target.value)}
              required
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] font-semibold"
            >
              {driversList.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.full_name} ({d.live_state === "AVAILABLE" ? "Sẵn sàng" : d.live_state === "ON_TRIP" ? "Đang chạy" : "Tạm nghỉ"} · {d.rating_avg}★)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold mb-1">Chọn Phương tiện của tài xế</label>
            <select
              value={dispatchVehicleId}
              onChange={(e) => setDispatchVehicleId(e.target.value)}
              required
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A]"
            >
              {(selectedDispatchDriverObj?.vehicles || []).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.brand} {v.model} · {v.license_plate} (Tối đa {v.max_shared_seats} ghế khách)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold mb-1">Giờ xuất phát điều phối</label>
            <input
              type="datetime-local"
              required
              value={dispatchDepartTime}
              onChange={(e) => setDispatchDepartTime(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A]"
            />
          </div>

          <div>
            <label className="block font-semibold mb-1">Ghi chú lệnh điều phối cho tài xế</label>
            <input
              type="text"
              value={dispatchNotes}
              onChange={(e) => setDispatchNotes(e.target.value)}
              placeholder="Ví dụ: Đón khách đúng giờ theo thứ tự lộ trình..."
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateDispatchOpen(false)}
              className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={submittingDispatch}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold inline-flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submittingDispatch ? "Đang điều phối..." : "Xác nhận Giao chuyến"}
            </button>
          </div>
        </form>
      </IosBottomSheet>

      {/* MODAL 2: GHÉP ĐƠN KHÁCH VÀO CHUYẾN ĐANG MỞ SẴN */}
      <IosBottomSheet
        open={Boolean(assignModalReq)}
        onClose={() => setAssignModalReq(null)}
        maxWidthClass="max-w-lg"
      >
        {assignModalReq && (
          <form onSubmit={submitAssignRequestToTrip} className="space-y-4 text-xs">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Ghép đơn của {assignModalReq.passenger_name} vào chuyến đang mở
              </h3>
              <p className="text-slate-500 mt-0.5">
                Chặng khách đi: {assignModalReq.origin_name.split(",")[0]} → {assignModalReq.dest_name.split(",")[0]}
              </p>
            </div>

            <div>
              <label className="block font-semibold mb-1">Chọn chuyến xe phù hợp còn chỗ trên đoạn đường này</label>
              <select
                value={assignTargetTripId}
                onChange={(e) => setAssignTargetTripId(e.target.value)}
                required
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A]"
              >
                {activeTrips
                  .filter((t) => t.status === "OPEN" || t.status === "FULL")
                  .map((t) => {
                    const isSug = assignModalReq.suggested_trips?.some((s) => s.trip_id === t.id);
                    return (
                      <option key={t.id} value={t.id}>
                        {isSug ? "★ Gợi ý khớp tuyến · " : ""}Chuyến #{t.id}: {t.origin_name.split(",")[0]} →{" "}
                        {t.dest_name.split(",")[0]} · TX {t.driver_name} ({formatDateTimeVN(t.departure_time)})
                      </option>
                    );
                  })}
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAssignModalReq(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={submittingDispatch}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
              >
                {submittingDispatch ? "Đang ghép..." : "Xác nhận Ghép vào chuyến"}
              </button>
            </div>
          </form>
        )}
      </IosBottomSheet>

      {/* MODAL 3: ĐỔI TÀI XẾ CHO CHUYẾN XE KHI GẶP SỰ CỐ */}
      <IosBottomSheet
        open={Boolean(reassignTrip)}
        onClose={() => setReassignTrip(null)}
        maxWidthClass="max-w-lg"
      >
        {reassignTrip && (
          <form onSubmit={submitReassignDriver} className="space-y-4 text-xs">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Đổi Tài xế phục vụ Chuyến #{reassignTrip.id}
              </h3>
              <p className="text-slate-500 mt-0.5">
                Tài xế hiện tại: <strong>{reassignTrip.driver_name}</strong> · Tuyến:{" "}
                {reassignTrip.origin_name.split(",")[0]} → {reassignTrip.dest_name.split(",")[0]}
              </p>
            </div>

            <div>
              <label className="block font-semibold mb-1">Chọn Tài xế thay thế</label>
              <select
                value={reassignDriverId}
                onChange={(e) => handleSelectReassignDriver(e.target.value)}
                required
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A]"
              >
                {driversList
                  .filter((d) => d.id !== reassignTrip.driver_id)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.full_name} ({d.live_state === "AVAILABLE" ? "Sẵn sàng" : "Đang bận"} · {d.rating_avg}★)
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold mb-1">Chọn Phương tiện thay thế</label>
              <select
                value={reassignVehicleId}
                onChange={(e) => setReassignVehicleId(e.target.value)}
                required
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A]"
              >
                {(selectedReassignDriverObj?.vehicles || []).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.brand} {v.model} · {v.license_plate} ({v.max_shared_seats} ghế khách)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold mb-1">Lý do điều phối đổi tài xế</label>
              <input
                type="text"
                required
                value={reassignReason}
                onChange={(e) => setReassignReason(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReassignTrip(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-semibold"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={submittingDispatch}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold"
              >
                {submittingDispatch ? "Đang chuyển..." : "Xác nhận Đổi tài xế"}
              </button>
            </div>
          </form>
        )}
      </IosBottomSheet>
    </div>
  );
}
