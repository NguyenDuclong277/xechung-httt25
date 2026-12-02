import { useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { IOS_SPRING } from "./utils/iosMotion";
import Navbar from "./components/Navbar";
import AuthPage from "./pages/AuthPage";
import ExplorePage from "./pages/ExplorePage";
import PostTripPage from "./pages/PostTripPage";
import BookingsPage from "./pages/BookingsPage";
import MessagesPage from "./pages/MessagesPage";
import ReportsPage from "./pages/ReportsPage";
import AdminPage from "./pages/AdminPage";
import ProfilePage from "./pages/ProfilePage";

/**
 * Chốt chặn Cấp 2 (Thành viên đã đăng nhập: Khách hàng / Tài xế / Admin)
 * Nếu là Khách vãng lai (!user) thực hiện truy cập chức năng cần tài khoản -> Yêu cầu Đăng nhập / Đăng ký
 */
function RequireAuthRoute({ children }) {
  const { user, showToast } = useAuth();
  const location = useLocation();

  useEffect(() => {
    if (!user) {
      showToast(
        "Yêu cầu đăng nhập",
        "Vui lòng đăng nhập hoặc đăng ký tài khoản để sử dụng chức năng này.",
        "info"
      );
    }
  }, [user, showToast]);

  if (!user) {
    return (
      <Navigate
        to="/login"
        state={{ from: location.pathname + location.search }}
        replace
      />
    );
  }
  return children;
}

/**
 * Chốt chặn Cấp 3 (Quyền tối cao: Quản trị viên ADMIN)
 * Ẩn và chặn tuyệt đối mọi truy cập từ Khách vãng lai lẫn Tài khoản thường (role !== 'ADMIN')
 */
function RequireAdminRoute({ children }) {
  const { user, showToast } = useAuth();

  useEffect(() => {
    if (!user || user.role !== "ADMIN") {
      showToast(
        "Truy cập bị từ chối",
        "Trang quản trị hệ thống bị ẩn và chỉ dành riêng cho Quản trị viên.",
        "error"
      );
    }
  }, [user, showToast]);

  if (!user || user.role !== "ADMIN") {
    return <Navigate to="/" replace />;
  }
  return children;
}

function AnimatedRoutes() {
  const location = useLocation();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, x: 14 }}
        animate={{ opacity: 1, x: 0, transitionEnd: { transform: "none" } }}
        exit={{ opacity: 0, x: -10 }}
        transition={IOS_SPRING}
        className="flex-1 flex flex-col"
      >
        <Routes location={location}>
          {/* Cấp 1: Khách vãng lai được xem tự do Trang chủ Tìm chuyến (/) và Trang Đăng nhập/Đăng ký (/login) */}
          <Route path="/" element={<ExplorePage />} />
          <Route path="/login" element={<AuthPage />} />

          {/* Cấp 2: Các trang yêu cầu đăng nhập (Khách hàng / Tài xế) */}
          <Route
            path="/post-trip"
            element={
              <RequireAuthRoute>
                <PostTripPage />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/bookings"
            element={
              <RequireAuthRoute>
                <BookingsPage />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/messages"
            element={
              <RequireAuthRoute>
                <MessagesPage />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/reports"
            element={
              <RequireAuthRoute>
                <ReportsPage />
              </RequireAuthRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <RequireAuthRoute>
                <ProfilePage />
              </RequireAuthRoute>
            }
          />

          {/* Cấp 3: Trang Quản trị tối cao - Ẩn tuyệt đối với Khách vãng lai và Tài khoản thường */}
          <Route
            path="/admin"
            element={
              <RequireAdminRoute>
                <AdminPage />
              </RequireAdminRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </motion.div>
    </AnimatePresence>
  );
}

function AppShell() {
  const { loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0F172A] text-sm font-medium text-slate-500">
        Đang tải ứng dụng...
      </div>
    );
  }

  const isAuthScreen = location.pathname === "/login";

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0F172A] transition-colors duration-200 overflow-x-hidden">
      {!isAuthScreen && <Navbar />}
      <main className={`flex-1 flex flex-col ${!isAuthScreen ? "pb-20 md:pb-0" : ""}`}>
        <AnimatedRoutes />
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppShell />
      </BrowserRouter>
    </AuthProvider>
  );
}
