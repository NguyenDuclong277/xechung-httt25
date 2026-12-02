import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useAuth } from "../context/AuthContext";
import { IOS_SPRING, IOS_TAP } from "../utils/iosMotion";
import {
  Car,
  Compass,
  PlusCircle,
  CalendarCheck,
  MessageSquare,
  BarChart3,
  ShieldCheck,
  LogOut,
  Star,
  Bell,
  Settings,
  LogIn,
  UserPlus,
} from "lucide-react";
import { formatDateTimeVN } from "../api/client";

export default function Navbar() {
  const {
    user,
    logout,
    notifications,
    unreadNotifications,
    markAllNotificationsRead,
    activeRole,
  } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [bellOpen, setBellOpen] = useState(false);

  const isGuest = !user;
  const isAdmin = Boolean(user && user.role === "ADMIN");
  const isDriverMode = Boolean(user && activeRole === "driver");

  // Menu điều hướng theo 3 phân cấp: Vãng lai (Guest) | Khách hàng & Tài xế (User) | Quản trị viên (Admin)
  const navItems = isGuest
    ? [{ path: "/", label: "Tìm chuyến", icon: Compass }]
    : isDriverMode
    ? [
        { path: "/bookings", label: "Chuyến đã đăng", icon: CalendarCheck },
        { path: "/post-trip", label: "Đăng chuyến", icon: PlusCircle },
        { path: "/", label: "Tìm chuyến", icon: Compass },
        { path: "/messages", label: "Tin nhắn", icon: MessageSquare },
        { path: "/reports", label: "Thống kê", icon: BarChart3 },
      ]
    : [
        { path: "/", label: "Tìm chuyến", icon: Compass },
        { path: "/bookings", label: "Quản lý chỗ đặt", icon: CalendarCheck },
        { path: "/messages", label: "Tin nhắn", icon: MessageSquare },
        ...(isAdmin ? [{ path: "/reports", label: "Thống kê", icon: BarChart3 }] : []),
      ];

  // Chỉ duy nhất ADMIN mới nhìn thấy mục Quản trị
  if (isAdmin) {
    navItems.push({ path: "/admin", label: "Quản trị", icon: ShieldCheck });
  }

  const mobileNavItems = isGuest
    ? [
        { path: "/", label: "Tìm chuyến", icon: Compass },
        { path: "/login", label: "Đăng nhập", icon: LogIn },
        { path: "/login?mode=register", label: "Đăng ký", icon: UserPlus },
      ]
    : [
        ...navItems,
        { path: "/profile", label: "Cài đặt", icon: Settings },
      ];

  const initials = (user?.full_name || "KH")
    .split(" ")
    .slice(-2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  const roleRatingAvg = isDriverMode ? user?.rating_avg : user?.pax_rating_avg;
  const roleRatingCount = isDriverMode ? user?.rating_count : user?.pax_rating_count;
  const isProfileActive = location.pathname === "/profile";

  return (
    <>
      <header className="bg-slate-900 dark:bg-[#0B1120] text-white border-b border-slate-800 sticky top-0 z-40 shadow-md transition-colors">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 lg:px-8 h-16 md:h-20 flex items-center justify-between gap-2 sm:gap-3">
          {/* Logo + Khẩu hiệu */}
          <Link to="/" className="flex items-center gap-2.5 sm:gap-3 shrink-0 ios-pressable">
            <div
              className={`w-10 h-10 md:w-11 md:h-11 rounded-2xl flex items-center justify-center text-white shadow-md transition-colors ${
                isDriverMode
                  ? "bg-amber-500 shadow-amber-500/30"
                  : "bg-blue-600 shadow-blue-500/30"
              }`}
            >
              <Car className="w-5 h-5 md:w-6 md:h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-extrabold text-base sm:text-lg tracking-tight text-white">
                  XeChung
                </span>
                {isGuest && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                    Khách vãng lai
                  </span>
                )}
              </div>
              <p className="hidden sm:block text-[11px] text-slate-300 leading-none mt-1">
                Cùng cung đường, nhẹ chi phí
              </p>
            </div>
          </Link>

          {/* Thanh điều hướng trung tâm trên Máy tính với hiệu ứng trượt tab layoutId chuẩn iOS */}
          <nav className="hidden md:flex items-center gap-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className="relative flex flex-col items-center justify-center min-w-[90px] px-3.5 py-2 rounded-2xl ios-pressable"
                >
                  {active && (
                    <motion.div
                      layoutId="navbar-desktop-active-pill"
                      transition={IOS_SPRING}
                      className={`absolute inset-0 rounded-2xl ${
                        isDriverMode
                          ? "bg-amber-500 shadow-lg shadow-amber-500/30"
                          : "bg-blue-600 shadow-lg shadow-blue-600/35"
                      }`}
                    />
                  )}
                  <div
                    className={`relative z-10 flex flex-col items-center justify-center gap-1.5 ${
                      active
                        ? isDriverMode
                          ? "text-slate-950 font-extrabold"
                          : "text-white font-extrabold"
                        : "text-slate-300 hover:text-white font-medium"
                    }`}
                  >
                    <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 1.8} />
                    <span className="text-[11px] leading-none">{item.label}</span>
                  </div>
                  {active && (
                    <motion.span
                      layoutId="navbar-desktop-active-dot"
                      transition={IOS_SPRING}
                      className={`absolute -bottom-1 z-10 w-6 h-1 rounded-full ${
                        isDriverMode ? "bg-amber-200" : "bg-sky-300"
                      }`}
                    />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Góc phải: Nút Đăng nhập/Đăng ký cho Vãng lai HOẶC Chuông + Hồ sơ cho Thành viên */}
          {isGuest ? (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold border border-slate-700 transition ios-pressable"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Đăng nhập</span>
              </Link>
              <Link
                to="/login?mode=register"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-md shadow-blue-600/30 transition ios-pressable"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Đăng ký</span>
              </Link>
            </div>
          ) : (
            <div className="flex items-center gap-2 sm:gap-2.5">
              {/* Chuông thông báo */}
              <div className="relative">
                <motion.button
                  type="button"
                  whileTap={IOS_TAP}
                  onClick={() => setBellOpen(!bellOpen)}
                  className="relative p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
                  title="Thông báo"
                >
                  <Bell className="w-4 h-4" />
                  {unreadNotifications > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                      {unreadNotifications > 9 ? "9+" : unreadNotifications}
                    </span>
                  )}
                </motion.button>

                <AnimatePresence>
                  {bellOpen && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.92, y: -8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.94, y: -6 }}
                      transition={IOS_SPRING}
                      style={{ transformOrigin: "top right", willChange: "transform, opacity" }}
                      className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-24px)] bg-white dark:bg-[#1E293B] text-slate-900 dark:text-slate-100 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl z-50 overflow-hidden"
                    >
                      <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                          Thông báo ({unreadNotifications} mới)
                        </span>
                        <button
                          type="button"
                          onClick={markAllNotificationsRead}
                          className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          Đã đọc tất cả
                        </button>
                      </div>
                      <div className="max-h-72 overflow-y-auto ios-scroll divide-y divide-slate-100 dark:divide-slate-700/60">
                        {notifications.length === 0 ? (
                          <p className="p-5 text-center text-xs text-slate-400">Chưa có thông báo nào.</p>
                        ) : (
                          notifications.slice(0, 15).map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => {
                                setBellOpen(false);
                                if (n.link) navigate(n.link);
                              }}
                              className={`w-full text-left px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 ${
                                !n.is_read ? "bg-blue-50/50 dark:bg-blue-900/20" : ""
                              }`}
                            >
                              <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{n.title}</p>
                              {n.body && (
                                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{n.body}</p>
                              )}
                              <p className="text-[10px] text-slate-400 mt-1">{formatDateTimeVN(n.created_at)}</p>
                            </button>
                          ))
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Nút Hồ sơ & Cài đặt cá nhân */}
              <Link
                to="/profile"
                className={`flex items-center gap-2 pl-2 pr-2.5 sm:pr-3 py-1.5 rounded-2xl border transition ios-pressable ${
                  isProfileActive
                    ? isDriverMode
                      ? "bg-amber-500/20 border-amber-400 text-white"
                      : "bg-blue-600/30 border-blue-400 text-white"
                    : "bg-slate-800/90 border-slate-700/80 hover:bg-slate-800 text-slate-100"
                }`}
                title="Hồ sơ cá nhân, Chuyển đổi vai trò & Cài đặt giao diện"
              >
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-extrabold text-white ${
                    isDriverMode ? "bg-amber-500 text-slate-950" : "bg-blue-600"
                  }`}
                >
                  {initials}
                </div>
                <div className="hidden sm:block text-left">
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs font-bold text-white leading-tight">{user.full_name}</p>
                    <Settings className="w-3.5 h-3.5 text-slate-300" />
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 leading-tight">
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                        isAdmin
                          ? "bg-purple-500/30 text-purple-200"
                          : isDriverMode
                          ? "bg-amber-500/25 text-amber-300"
                          : "bg-blue-500/25 text-blue-300"
                      }`}
                    >
                      {isAdmin ? "Quản trị viên" : isDriverMode ? "Tài xế" : "Hành khách"}
                    </span>
                    {roleRatingCount > 0 ? (
                      <span className="text-[11px] text-amber-400 font-semibold inline-flex items-center gap-0.5">
                        <Star className="w-3 h-3 fill-amber-400" />
                        {roleRatingAvg}
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400">Chưa có đánh giá</span>
                    )}
                  </div>
                </div>
              </Link>

              <motion.button
                whileTap={IOS_TAP}
                onClick={() => logout()}
                title="Đăng xuất"
                className="p-2.5 rounded-xl bg-slate-800 text-rose-400 hover:bg-rose-950/60 hover:text-rose-300 transition"
              >
                <LogOut className="w-4 h-4" />
              </motion.button>
            </div>
          )}
        </div>
      </header>

      {/* Thanh điều hướng đáy cố định trên Điện thoại (Mobile Bottom Tab Bar chuẩn iOS/Android) */}
      <nav className="fixed bottom-0 inset-x-0 z-40 flex md:hidden justify-around items-center border-t border-slate-800 px-1.5 py-1.5 bg-slate-900/95 dark:bg-[#0B1120]/95 backdrop-blur-md shadow-2xl">
        {mobileNavItems.map((item) => {
          const Icon = item.icon;
          const fullPath = location.pathname + location.search;
          const active = fullPath === item.path || (
            !item.path.includes("?") && location.pathname === item.path && !location.search
          );
          return (
            <Link
              key={item.path}
              to={item.path}
              className="relative flex-1 flex flex-col items-center justify-center py-1.5 rounded-xl text-[10px] ios-pressable"
            >
              {active && (
                <motion.div
                  layoutId="navbar-mobile-active-pill"
                  transition={IOS_SPRING}
                  className={`absolute inset-x-1 inset-y-0.5 rounded-xl ${
                    isDriverMode ? "bg-amber-500" : "bg-blue-600"
                  }`}
                />
              )}
              <div
                className={`relative z-10 flex flex-col items-center gap-0.5 ${
                  active
                    ? isDriverMode
                      ? "text-slate-950 font-extrabold"
                      : "text-white font-extrabold"
                    : "text-slate-400"
                }`}
              >
                <Icon className="w-4 h-4" strokeWidth={active ? 2.3 : 1.8} />
                <span className="truncate max-w-[68px]">{item.label}</span>
              </div>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
