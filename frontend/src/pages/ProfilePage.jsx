import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import apiClient, { formatDateTimeVN } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { IOS_SPRING } from "../utils/iosMotion";
import {
  Star,
  User,
  Phone,
  MapPin,
  Save,
  Car,
  Sun,
  Moon,
  Settings,
  Lock,
  ChevronDown,
  ChevronUp,
  Bell,
  ShieldCheck,
  Users,
} from "lucide-react";

const PAGE_SIZE = 10;

export default function ProfilePage() {
  const {
    user,
    refreshProfile,
    showToast,
    activeRole,
    setActiveRole,
    darkMode,
    toggleDarkMode,
  } = useAuth();

  const [fullName, setFullName] = useState(user?.full_name || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [department, setDepartment] = useState(user?.department || "");
  const [saving, setSaving] = useState(false);

  // Đổi mật khẩu
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [changingPw, setChangingPw] = useState(false);

  // Tùy chọn cài đặt thông báo
  const [notifyBeforeDepart, setNotifyBeforeDepart] = useState(
    () => localStorage.getItem("carpool_pref_depart") !== "false"
  );
  const [notifyChatSound, setNotifyChatSound] = useState(
    () => localStorage.getItem("carpool_pref_chat") !== "false"
  );

  // Đánh giá từ cộng đồng: Thu gọn / Mở rộng & Xem thêm từng đợt 10 đánh giá
  const [reviewsExpanded, setReviewsExpanded] = useState(false);
  const [roleFilter, setRoleFilter] = useState("ALL"); // ALL | DRIVER | PASSENGER
  const [reviews, setReviews] = useState([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [hasMoreReviews, setHasMoreReviews] = useState(false);

  const totalDriverReviews = user?.rating_count || 0;
  const totalPaxReviews = user?.pax_rating_count || 0;
  const totalAllReviews = totalDriverReviews + totalPaxReviews;

  useEffect(() => {
    setFullName(user?.full_name || "");
    setPhone(user?.phone || "");
    setDepartment(user?.department || "");
  }, [user]);

  const fetchReviewsBatch = async (offsetVal = 0, filterRole = roleFilter, append = false) => {
    if (!user?.id) return;
    setLoadingReviews(true);
    try {
      const res = await apiClient.get(`/api/reviews/user/${user.id}`, {
        params: {
          limit: PAGE_SIZE,
          offset: offsetVal,
          role: filterRole === "ALL" ? undefined : filterRole,
        },
      });
      const batch = res.data || [];
      setReviews((prev) => (append ? [...prev, ...batch] : batch));
      setHasMoreReviews(batch.length === PAGE_SIZE);
    } catch {
    } finally {
      setLoadingReviews(false);
    }
  };

  useEffect(() => {
    if (reviewsExpanded && user?.id) {
      fetchReviewsBatch(0, roleFilter, false);
    }
  }, [reviewsExpanded, roleFilter, user?.id]);

  const handleLoadMoreReviews = () => {
    fetchReviewsBatch(reviews.length, roleFilter, true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.put("/api/auth/profile", { full_name: fullName, phone, department });
      await refreshProfile();
      showToast("Đã lưu thông tin hồ sơ cá nhân", "", "success");
    } catch (err) {
      showToast("Không thể lưu hồ sơ", err.response?.data?.detail || "", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setChangingPw(true);
    try {
      await apiClient.put("/api/auth/change-password", {
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setShowPasswordForm(false);
      showToast("Đã cập nhật mật khẩu mới thành công", "", "success");
    } catch (err) {
      showToast("Không thể đổi mật khẩu", err.response?.data?.detail || "", "error");
    } finally {
      setChangingPw(false);
    }
  };

  const handleRoleSwitch = (role) => {
    if (role === activeRole) return;
    setActiveRole(role);
    showToast(
      role === "driver" ? "Đã chuyển sang chế độ Tài xế" : "Đã chuyển sang chế độ Hành khách",
      role === "driver"
        ? "Bạn có thể đăng chuyến xe mới, quản lý hành khách và xem biểu đồ thu nhập."
        : "Bạn có thể tìm kiếm chuyến xe theo lộ trình và đặt chỗ đi cùng.",
      "info"
    );
  };

  const handleThemeSelect = (wantDark) => {
    if (Boolean(darkMode) !== Boolean(wantDark)) {
      toggleDarkMode();
      showToast(
        wantDark ? "Đã bật Giao diện Ban đêm (Tối)" : "Đã bật Giao diện Ban ngày (Sáng)",
        "",
        "info"
      );
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* ==================== 1. CÀI ĐẶT VAI TRÒ & GIAO DIỆN HIỂN THỊ ==================== */}
      <div className="bg-white dark:bg-[#1E293B] rounded-3xl p-6 shadow-sm border border-slate-100 dark:border-slate-700/70 space-y-6">
        <div className="flex items-center gap-2.5">
          <div className="p-2.5 rounded-2xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Cài đặt người dùng & Trải nghiệm
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tùy chỉnh vai trò sử dụng ứng dụng, chế độ giao diện Sáng / Tối và thông báo hành trình
            </p>
          </div>
        </div>

        {/* Chuyển đổi vai trò: Hành khách vs Tài xế */}
        <div className="space-y-2.5">
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Vai trò sử dụng hiện tại
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <button
              type="button"
              onClick={() => handleRoleSwitch("passenger")}
              className={`text-left p-4 rounded-2xl border-2 transition-all flex items-start gap-3.5 ${
                activeRole === "passenger"
                  ? "border-blue-600 bg-blue-50/70 dark:bg-blue-500/15 shadow-sm"
                  : "border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-slate-600"
              }`}
            >
              <div
                className={`p-2.5 rounded-xl shrink-0 ${
                  activeRole === "passenger"
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-500"
                }`}
              >
                <Users className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    Chế độ Hành khách
                  </p>
                  {activeRole === "passenger" && (
                    <motion.span
                      layoutId="profile-active-role-badge"
                      transition={IOS_SPRING}
                      className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-blue-600 text-white"
                    >
                      Đang dùng
                    </motion.span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Ưu tiên tìm kiếm lộ trình, đặt chỗ đi cùng và theo dõi thời gian xe tới điểm đón.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleRoleSwitch("driver")}
              className={`text-left p-4 rounded-2xl border-2 transition-all flex items-start gap-3.5 ${
                activeRole === "driver"
                  ? "border-amber-500 bg-amber-50/70 dark:bg-amber-500/15 shadow-sm"
                  : "border-slate-200 dark:border-slate-700 hover:border-amber-300 dark:hover:border-slate-600"
              }`}
            >
              <div
                className={`p-2.5 rounded-xl shrink-0 ${
                  activeRole === "driver"
                    ? "bg-amber-500 text-slate-950"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-500"
                }`}
              >
                <Car className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    Chế độ Tài xế
                  </p>
                  {activeRole === "driver" && (
                    <motion.span
                      layoutId="profile-active-role-badge"
                      transition={IOS_SPRING}
                      className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500 text-slate-950"
                    >
                      Đang dùng
                    </motion.span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Mở chức năng Đăng chuyến xe mới, quản lý sơ đồ ghế hành khách và xem biểu đồ thu nhập.
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* Chế độ giao diện: Sáng (Light) vs Tối (Dark) */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-700/70">
          <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Chế độ hiển thị màn hình (Sáng / Tối)
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <button
              type="button"
              onClick={() => handleThemeSelect(false)}
              className={`text-left p-4 rounded-2xl border-2 transition-all flex items-center gap-3.5 ${
                !darkMode
                  ? "border-blue-600 bg-blue-50/70 dark:bg-blue-500/15 shadow-sm"
                  : "border-slate-200 dark:border-slate-700 hover:border-slate-400"
              }`}
            >
              <div
                className={`p-2.5 rounded-xl ${
                  !darkMode
                    ? "bg-amber-400 text-slate-950"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-400"
                }`}
              >
                <Sun className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    Giao diện Ban ngày (Nền sáng)
                  </p>
                  {!darkMode && (
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-blue-600 text-white">
                      Đang bật
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Nền sáng rõ ràng, dễ quan sát bản đồ dưới ánh sáng ban ngày.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleThemeSelect(true)}
              className={`text-left p-4 rounded-2xl border-2 transition-all flex items-center gap-3.5 ${
                darkMode
                  ? "border-indigo-500 bg-indigo-500/15 shadow-sm"
                  : "border-slate-200 dark:border-slate-700 hover:border-slate-400"
              }`}
            >
              <div
                className={`p-2.5 rounded-xl ${
                  darkMode
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-500"
                }`}
              >
                <Moon className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    Giao diện Ban đêm (Nền tối)
                  </p>
                  {darkMode && (
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-500 text-white">
                      Đang bật
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Tông màu xám xanh trầm dịu mắt khi sử dụng hoặc lái xe vào ban đêm.
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* Tùy chọn nhắc nhở hành trình */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-700/70 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 cursor-pointer">
            <span className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
              <Bell className="w-4 h-4 text-blue-600" />
              Tự động báo khi xe chuẩn bị khởi hành & kết thúc
            </span>
            <input
              type="checkbox"
              checked={notifyBeforeDepart}
              onChange={(e) => {
                setNotifyBeforeDepart(e.target.checked);
                localStorage.setItem("carpool_pref_depart", String(e.target.checked));
              }}
              className="w-4 h-4 accent-blue-600"
            />
          </label>
          <label className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 cursor-pointer">
            <span className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Hiển thị thông báo nổi khi có tin nhắn mới
            </span>
            <input
              type="checkbox"
              checked={notifyChatSound}
              onChange={(e) => {
                setNotifyChatSound(e.target.checked);
                localStorage.setItem("carpool_pref_chat", String(e.target.checked));
              }}
              className="w-4 h-4 accent-blue-600"
            />
          </label>
        </div>
      </div>

      {/* ==================== 2. THÔNG TIN HỒ SƠ CÁ NHÂN & BẢO MẬT ==================== */}
      <div className="bg-white dark:bg-[#1E293B] rounded-3xl p-6 shadow-sm border border-slate-100 dark:border-slate-700/70 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Thông tin cá nhân</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Số điện thoại của bạn được bảo mật và chỉ hiển thị cho tài xế hoặc hành khách khi chuyến xe đã xác nhận chỗ.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowPasswordForm(!showPasswordForm)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{showPasswordForm ? "Đóng đổi mật khẩu" : "Đổi mật khẩu"}</span>
          </button>
        </div>

        <form onSubmit={handleSave} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Họ và tên
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Số điện thoại liên hệ
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]"
              />
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Khu vực thường xuyên di chuyển
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]"
              />
            </div>
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition"
            >
              <Save className="w-4 h-4" /> {saving ? "Đang lưu..." : "Lưu thông tin"}
            </button>
          </div>
        </form>

        {showPasswordForm && (
          <form
            onSubmit={handleChangePassword}
            className="pt-4 border-t border-slate-100 dark:border-slate-700 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Mật khẩu hiện tại
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Mật khẩu mới (tối thiểu 6 ký tự)
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]"
              />
            </div>
            <button
              type="submit"
              disabled={changingPw}
              className="py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
            >
              {changingPw ? "Đang cập nhật..." : "Xác nhận đổi mật khẩu"}
            </button>
          </form>
        )}
      </div>

      {/* ==================== 3. ĐÁNH GIÁ TỪ CỘNG ĐỒNG (THU GỌN & XEM THÊM 10 ĐÁNH GIÁ/LẦN) ==================== */}
      <div className="bg-white dark:bg-[#1E293B] rounded-3xl p-6 shadow-sm border border-slate-100 dark:border-slate-700/70 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Đánh giá từ cộng đồng ({totalAllReviews} lượt nhận xét)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Điểm uy tín được tổng hợp thực tế từ các chuyến xe đã hoàn thành giúp tăng độ tin cậy khi đặt chỗ hoặc nhận khách.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setReviewsExpanded(!reviewsExpanded)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 text-blue-600 dark:text-blue-400 text-xs font-bold transition"
          >
            <span>
              {reviewsExpanded
                ? "Thu gọn danh sách đánh giá"
                : totalAllReviews > 0
                ? `Xem chi tiết (${Math.min(PAGE_SIZE, totalAllReviews)} đánh giá/lần)`
                : "Xem danh sách đánh giá"}
            </span>
            {reviewsExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>

        {/* 2 Thẻ giải thích rõ ý nghĩa điểm uy tín của Tài xế và Hành khách */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div
            onClick={() => {
              setRoleFilter("DRIVER");
              setReviewsExpanded(true);
            }}
            className={`p-4 rounded-2xl border cursor-pointer transition ${
              roleFilter === "DRIVER" && reviewsExpanded
                ? "border-amber-500 bg-amber-50/70 dark:bg-amber-500/15"
                : "border-slate-100 dark:border-slate-700/70 bg-slate-50/70 dark:bg-slate-800/50"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Uy tín khi bạn cầm lái (Vai trò Tài xế)
              </span>
              {totalDriverReviews > 0 ? (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-xs font-extrabold">
                  ★ {user?.rating_avg} ({totalDriverReviews} đánh giá)
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[11px] font-semibold">
                  Chưa có đánh giá
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
              Do hành khách chấm điểm về sự an toàn, đúng giờ và thái độ thân thiện khi đi trên chuyến xe bạn lái.
            </p>
          </div>

          <div
            onClick={() => {
              setRoleFilter("PASSENGER");
              setReviewsExpanded(true);
            }}
            className={`p-4 rounded-2xl border cursor-pointer transition ${
              roleFilter === "PASSENGER" && reviewsExpanded
                ? "border-blue-500 bg-blue-50/70 dark:bg-blue-500/15"
                : "border-slate-100 dark:border-slate-700/70 bg-slate-50/70 dark:bg-slate-800/50"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Uy tín khi bạn đi cùng xe (Vai trò Hành khách)
              </span>
              {totalPaxReviews > 0 ? (
                <span className="px-2.5 py-0.5 rounded-full bg-blue-600 text-white text-xs font-extrabold">
                  ★ {user?.pax_rating_avg} ({totalPaxReviews} đánh giá)
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[11px] font-semibold">
                  Chưa có đánh giá
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
              Do tài xế chấm điểm về việc ra điểm đón đúng hẹn và sự lịch sự khi bạn đặt chỗ đi cùng chuyến xe.
            </p>
          </div>
        </div>

        {/* Danh sách nhận xét chi tiết (Chỉ hiển thị khi người dùng bấm mở rộng, mỗi lần tải 10 đánh giá) */}
        {reviewsExpanded && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-700 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5 text-xs font-bold">
                {[
                  { k: "ALL", l: `Tất cả (${totalAllReviews})` },
                  { k: "DRIVER", l: `Khi cầm lái (${totalDriverReviews})` },
                  { k: "PASSENGER", l: `Khi đi cùng (${totalPaxReviews})` },
                ].map((f) => {
                  const active = roleFilter === f.k;
                  return (
                    <button
                      key={f.k}
                      type="button"
                      onClick={() => setRoleFilter(f.k)}
                      className={`relative px-3 py-1 rounded-xl transition ${
                        active
                          ? "text-white"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {active && (
                        <motion.div
                          layoutId="profile-review-filter-pill"
                          transition={IOS_SPRING}
                          className="absolute inset-0 rounded-xl bg-blue-600 shadow-sm"
                        />
                      )}
                      <span className="relative z-10">{f.l}</span>
                    </button>
                  );
                })}
              </div>
              <span className="text-[11px] text-slate-400">
                Đang hiển thị {reviews.length} nhận xét (Tải tối đa {PAGE_SIZE} nhận xét mỗi lần)
              </span>
            </div>

            {reviews.length === 0 && !loadingReviews ? (
              <p className="py-6 text-center text-xs text-slate-400">
                Chưa có nhận xét nào trong mục này.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {reviews.map((r) => (
                  <div key={r.id} className="py-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {r.reviewer?.full_name} ·{" "}
                        <span className="text-slate-400 font-normal">
                          {r.reviewer_role === "PASSENGER"
                            ? "Nhận xét chuyến xe bạn cầm lái"
                            : "Nhận xét khi bạn đi cùng chuyến xe"}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-amber-500 font-bold">
                        <Star className="w-3.5 h-3.5 fill-amber-400" /> {r.rating} sao
                      </span>
                    </div>
                    {r.comment && (
                      <p className="text-slate-600 dark:text-slate-300">{r.comment}</p>
                    )}
                    <p className="text-[10px] text-slate-400">{formatDateTimeVN(r.created_at)}</p>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {hasMoreReviews && (
                <button
                  type="button"
                  disabled={loadingReviews}
                  onClick={handleLoadMoreReviews}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition disabled:opacity-50"
                >
                  {loadingReviews
                    ? "Đang tải thêm..."
                    : `Xem thêm ${PAGE_SIZE} đánh giá tiếp theo`}
                </button>
              )}
              <button
                type="button"
                onClick={() => setReviewsExpanded(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs font-bold transition"
              >
                Thu gọn danh sách
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
