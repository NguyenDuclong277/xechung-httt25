import { useState, useEffect } from "react";
import { Navigate } from "react-router-dom";
import apiClient from "../api/client";
import { useAuth } from "../context/AuthContext";
import { ShieldCheck, UserCheck, UserX, Star, Sliders, Save, Mail, Phone } from "lucide-react";

export default function AdminPage() {
  const { user, showToast } = useAuth();
  const [users, setUsers] = useState([]);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);

  const isAdmin = Boolean(user && user.role === "ADMIN");

  const loadAll = async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [uRes, sRes] = await Promise.all([
        apiClient.get("/api/admin/users"),
        apiClient.get("/api/admin/settings"),
      ]);
      setUsers(uRes.data);
      setSettings(sRes.data);
    } catch {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      loadAll();
    }
  }, [isAdmin]);

  // Chốt chặn bảo mật kép: Không bao giờ hiển thị giao diện Admin nếu không phải ADMIN
  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }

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
      showToast("Đã lưu tham số cấu hình", "", "success");
    } catch (err) {
      showToast("Không thể lưu", err.response?.data?.detail || "", "error");
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6">
      <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-4 sm:p-5 shadow-sm border border-slate-100 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0" />
            <span>Quản trị người dùng & Tham số vận hành</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Khu vực dành riêng cho Quản trị viên cao cấp của hệ thống XeChung
          </p>
        </div>
        <span className="text-xs font-bold px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400">
          {users.length} tài khoản
        </span>
      </div>

      {/* Danh sách người dùng: Tự động hiển thị dạng Thẻ trên Điện thoại & dạng Bảng trên Máy tính */}
      <div className="bg-white dark:bg-[#1E293B] rounded-2xl shadow-sm border border-slate-100 dark:border-slate-700/70 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-400">Đang tải danh sách tài khoản...</div>
        ) : (
          <>
            {/* Giao diện Thẻ trên Điện thoại (Mobile View) */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-700/60">
              {users.map((u) => (
                <div key={u.id} className="p-4 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">
                          {u.full_name}
                        </span>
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
                        <button
                          type="button"
                          onClick={() => toggleUserStatus(u.id)}
                          className={`px-3.5 py-1.5 rounded-xl font-bold text-xs shadow-sm ${
                            u.is_active
                              ? "bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300"
                              : "bg-emerald-600 text-white"
                          }`}
                        >
                          {u.is_active ? "Khóa tài khoản" : "Mở khóa"}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Giao diện Bảng trên Máy tính (Desktop View) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-100 dark:border-slate-700 text-slate-500 dark:text-slate-400 uppercase">
                    <th className="py-3 px-4">ID</th>
                    <th className="py-3 px-4">Họ và Tên</th>
                    <th className="py-3 px-4">Liên hệ</th>
                    <th className="py-3 px-4">Phân cấp</th>
                    <th className="py-3 px-4">Uy tín</th>
                    <th className="py-3 px-4">Trạng thái</th>
                    <th className="py-3 px-4 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-bold">#{u.id}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-white">
                        {u.full_name}
                      </td>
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

      <form
        onSubmit={handleSaveSettings}
        className="bg-white dark:bg-[#1E293B] rounded-2xl p-4 sm:p-6 shadow-sm border border-slate-100 dark:border-slate-700/70 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-blue-600" />
            <span>Tham số vận hành hệ thống</span>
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
    </div>
  );
}
