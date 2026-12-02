import { useState, useEffect } from "react";
import { useNavigate, useLocation, useSearchParams, Navigate, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useAuth } from "../context/AuthContext";
import { IOS_SPRING } from "../utils/iosMotion";
import { Car, MapPin, ShieldCheck, Clock, Lock, Mail, Phone, User, ArrowLeft } from "lucide-react";

export default function AuthPage() {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const initialRegisterMode = searchParams.get("mode") === "register";
  const [isLogin, setIsLogin] = useState(!initialRegisterMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [area, setArea] = useState("TP. Hồ Chí Minh");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setIsLogin(searchParams.get("mode") !== "register");
  }, [searchParams]);

  const redirectPath = location.state?.from || "/";

  if (user) {
    return <Navigate to={redirectPath} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (isLogin) {
        await login(email, password);
      } else {
        await register({ full_name: fullName, email, phone, password, department: area });
      }
      navigate(redirectPath, { replace: true });
    } catch (err) {
      setError(
        err.response?.data?.detail || "Thông tin đăng nhập hoặc đăng ký chưa chính xác, vui lòng kiểm tra lại."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0F172A] flex flex-col items-center justify-center p-4 transition-colors">
      {/* Thanh quay lại xem với tư cách Khách vãng lai */}
      <div className="max-w-5xl w-full mb-3 flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#1E293B] border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-blue-600 shadow-sm transition ios-pressable"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Tiếp tục xem chuyến xe với tư cách Khách vãng lai</span>
        </Link>
      </div>

      {/* Khung cố định kích thước đồng nhất giữa Đăng nhập và Đăng ký (lg:h-[620px]) */}
      <div className="max-w-5xl w-full lg:h-[620px] grid grid-cols-1 lg:grid-cols-12 bg-white dark:bg-[#1E293B] rounded-3xl shadow-xl shadow-slate-200/70 dark:shadow-none border border-slate-100 dark:border-slate-700/70 overflow-hidden">
        {/* Cột trái: Giới thiệu thương hiệu */}
        <div className="lg:col-span-5 bg-gradient-to-br from-blue-600 via-blue-700 to-teal-600 text-white p-6 sm:p-10 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 bg-white/15 backdrop-blur px-3.5 py-1.5 rounded-full text-xs font-semibold mb-5 sm:mb-7">
              <Car className="w-4 h-4" />
              <span>XeChung · Cộng đồng đi chung xe</span>
            </div>
            <h1 className="text-xl sm:text-3xl font-extrabold leading-tight">
              Cùng cung đường, nhẹ chi phí mỗi ngày
            </h1>
            <p className="mt-2.5 sm:mt-3 text-blue-50 text-xs sm:text-sm leading-relaxed">
              Kết nối những người đi cùng tuyến đường để chia sẻ ghế trống trên xe — tiết kiệm chi phí di chuyển, văn minh và thân thiện với môi trường.
            </p>

            <div className="hidden sm:block mt-8 space-y-3.5 text-xs text-blue-50">
              <div className="flex items-start gap-3 bg-white/10 p-3.5 rounded-2xl">
                <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
                <div>
                  <p className="font-semibold text-white">Tìm chuyến đúng lộ trình</p>
                  <p className="opacity-90 mt-0.5">
                    Xem tuyến đường trực quan trên bản đồ, chọn điểm đón trả thuận tiện gần bạn.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 bg-white/10 p-3.5 rounded-2xl">
                <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
                <div>
                  <p className="font-semibold text-white">Chủ động thời gian di chuyển</p>
                  <p className="opacity-90 mt-0.5">
                    Cập nhật giờ dự kiến xe tới điểm đón và thông báo tự động khi xe sắp khởi hành.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 bg-white/10 p-3.5 rounded-2xl">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-sky-200" />
                <div>
                  <p className="font-semibold text-white">An tâm & minh bạch</p>
                  <p className="opacity-90 mt-0.5">
                    Xem thông tin phương tiện rõ ràng và trò chuyện trực tiếp với tài xế trước chuyến đi.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <p className="hidden sm:block mt-6 text-[11px] text-blue-100/85">
            Một tài khoản có thể linh hoạt chuyển đổi giữa vai trò Hành khách và Tài xế trong phần Cài đặt cá nhân.
          </p>
        </div>

        {/* Cột phải: Form Đăng nhập & Đăng ký đồng bộ cùng một kích thước cố định */}
        <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between h-full">
          <div>
            {/* Lời chào mừng viết lớn, trang trọng, dễ nhìn thấy ngay */}
            <div className="mb-5">
              <span className="inline-block text-xs font-bold uppercase tracking-widest text-blue-600 dark:text-blue-400 mb-1">
                Chào mừng quý khách
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-snug">
                {isLogin
                  ? "Chào mừng bạn trở lại với XeChung!"
                  : "Chào mừng bạn gia nhập cộng đồng XeChung!"}
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5">
                {isLogin
                  ? "Rất vui được đồng hành cùng bạn trên những hành trình an toàn và tiết kiệm hôm nay."
                  : "Đăng ký tài khoản để bắt đầu đặt chỗ hoặc chia sẻ chuyến xe cùng mọi người."}
              </p>
            </div>

            {/* Thanh chuyển đổi chức năng đặt ngay dưới lời chào mừng (Trượt tab layoutId chuẩn iOS) */}
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800 p-1.5 text-xs font-bold mb-5">
              {[
                { loginTab: true, label: "Đăng nhập tài khoản" },
                { loginTab: false, label: "Đăng ký tài khoản mới" },
              ].map((t) => {
                const active = isLogin === t.loginTab;
                return (
                  <button
                    key={t.label}
                    type="button"
                    onClick={() => {
                      setIsLogin(t.loginTab);
                      setError("");
                    }}
                    className="relative py-2.5 rounded-xl transition-all"
                  >
                    {active && (
                      <motion.div
                        layoutId="auth-mode-pill"
                        transition={IOS_SPRING}
                        className="absolute inset-0 rounded-xl bg-white dark:bg-slate-700 shadow-sm"
                      />
                    )}
                    <span
                      className={`relative z-10 ${
                        active
                          ? "text-blue-600 dark:text-white"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      }`}
                    >
                      {t.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium">
                {error}
              </div>
            )}

            {/* Vùng form có chiều cao ổn định để không bị co giãn khi chuyển tab */}
            <form onSubmit={handleSubmit} className="space-y-4">
              {isLogin ? (
                <div className="space-y-4 py-2 sm:py-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Địa chỉ Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="nhapemail@vidu.vn"
                        className="w-full pl-10 pr-3.5 py-3 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A] focus:ring-2 focus:ring-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Mật khẩu
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Nhập mật khẩu của bạn"
                        className="w-full pl-10 pr-3.5 py-3 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A] focus:ring-2 focus:ring-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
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
                          placeholder="Nguyễn Văn An"
                          className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A] focus:ring-2 focus:ring-blue-500 focus:outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Số điện thoại
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                        <input
                          type="text"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="0912 345 678"
                          className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A] focus:ring-2 focus:ring-blue-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Địa chỉ Email
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="email@vidu.vn"
                          className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A] focus:ring-2 focus:ring-blue-500 focus:outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Khu vực sinh sống
                      </label>
                      <div className="relative">
                        <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                        <input
                          type="text"
                          value={area}
                          onChange={(e) => setArea(e.target.value)}
                          placeholder="TP. Hồ Chí Minh"
                          className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A] focus:ring-2 focus:ring-blue-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Mật khẩu (tối thiểu 6 ký tự)
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Tạo mật khẩu bảo mật"
                        className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A] focus:ring-2 focus:ring-blue-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-md shadow-blue-500/20 transition"
              >
                {submitting
                  ? "Đang xử lý..."
                  : isLogin
                  ? "Đăng nhập vào XeChung"
                  : "Hoàn tất đăng ký tài khoản"}
              </button>
            </form>
          </div>

          <p className="text-center text-xs text-slate-400 dark:text-slate-500 pt-4 mt-4 border-t border-slate-100 dark:border-slate-800">
            {isLogin ? "Bạn chưa có tài khoản? " : "Bạn đã có tài khoản? "}
            <button
              type="button"
              onClick={() => {
                setIsLogin(!isLogin);
                setError("");
              }}
              className="font-bold text-blue-600 dark:text-blue-400 hover:underline"
            >
              {isLogin ? "Chuyển sang Đăng ký ngay" : "Chuyển sang Đăng nhập"}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
