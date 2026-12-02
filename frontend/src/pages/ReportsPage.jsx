import { useState, useEffect } from "react";
import apiClient from "../api/client";
import { useAuth } from "../context/AuthContext";
import {
  BarChart3,
  Leaf,
  Wallet,
  Star,
  Download,
  Calendar,
  CalendarDays,
  CalendarRange,
  ShieldCheck,
  Users,
  Filter,
  Car,
  Navigation,
} from "lucide-react";

function formatShortMoney(val) {
  const n = Number(val || 0);
  if (n <= 0) return "0đ";
  if (n >= 1_000_000) {
    const tr = (n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 2).replace(".", ",");
    return `${tr}tr`;
  }
  if (n >= 1_000) {
    return `${Math.round(n / 1_000)}k`;
  }
  return `${n.toLocaleString("vi-VN")}đ`;
}

/**
 * Biểu đồ cột thống nhất cho toàn bộ trang Thống kê:
 * Dùng chung một loại biểu đồ cột trực quan cho Thu nhập theo tuần, theo tháng, theo năm và theo từng tài xế.
 */
function UnifiedIncomeBarChart({
  title,
  description,
  icon: Icon,
  accentClass = "bg-blue-50 dark:bg-blue-500/15 text-blue-600",
  barColorClass = "bg-blue-600",
  items = [],
  emptyText,
  selectedKey = null,
  onSelectBar = null,
  buildSummarySentence = null,
}) {
  const [hoveredItem, setHoveredItem] = useState(null);

  const totalIncome = items.reduce((s, i) => s + (i.total_income || 0), 0);
  const totalCompleted = items.reduce((s, i) => s + (i.completed_trips || 0), 0);
  const totalPassengers = items.reduce((s, i) => s + (i.passengers_carried || 0), 0);
  const maxIncome = Math.max(...items.map((i) => i.total_income || 0), 1);

  const activeItem =
    hoveredItem ||
    (selectedKey ? items.find((i) => String(i.key) === String(selectedKey)) : null) ||
    items[items.length - 1] ||
    null;

  const defaultSentence = activeItem
    ? `${activeItem.fullLabel}: đạt thu nhập ${(activeItem.total_income || 0).toLocaleString(
        "vi-VN"
      )}đ từ ${activeItem.completed_trips || 0} chuyến hoàn thành, đón ${
        activeItem.passengers_carried || 0
      } lượt khách trên quãng đường ${activeItem.distance_km || 0} km.`
    : "";

  const summaryText = activeItem
    ? buildSummarySentence
      ? buildSummarySentence(activeItem)
      : defaultSentence
    : "";

  return (
    <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-5 shadow-sm border border-slate-100 dark:border-slate-700/70 space-y-4">
      {/* Tiêu đề biểu đồ & Tổng hợp nhanh */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className={`p-2.5 rounded-xl shrink-0 ${accentClass}`}>
            <Icon className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
            {description && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{description}</p>
            )}
          </div>
        </div>

        {items.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold">
              {totalCompleted} chuyến hoàn thành · {totalPassengers} lượt khách
            </span>
            <span className="px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-extrabold">
              Tổng: {totalIncome.toLocaleString("vi-VN")}đ
            </span>
          </div>
        )}
      </div>

      {/* Câu mô tả chi tiết khi chạm hoặc di chuột vào từng cột */}
      {items.length > 0 && summaryText && (
        <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-2 text-xs">
          <p className="text-slate-700 dark:text-slate-200 font-medium">{summaryText}</p>
          <div className="flex items-center gap-3 text-[11px] font-semibold shrink-0">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span className={`w-2.5 h-2.5 rounded-sm ${barColorClass}`} />
              Đã xác nhận thu:{" "}
              <strong className="text-emerald-600 dark:text-emerald-400">
                {(activeItem?.paid_income || 0).toLocaleString("vi-VN")}đ
              </strong>
            </span>
            {(activeItem?.unpaid_income || 0) > 0 && (
              <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" />
                Chờ thu: <strong>{(activeItem?.unpaid_income || 0).toLocaleString("vi-VN")}đ</strong>
              </span>
            )}
          </div>
        </div>
      )}

      {/* Vùng vẽ biểu đồ cột */}
      {items.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400">
          {emptyText || "Chưa có dữ liệu thu nhập trong khoảng thời gian này."}
        </div>
      ) : (
        <div className="pt-4 pb-2 overflow-x-auto">
          <div className="flex items-end gap-3 min-h-[210px] border-b border-slate-100 dark:border-slate-700/80 pb-3 px-2">
            {items.map((item) => {
              const income = item.total_income || 0;
              const paid = item.paid_income || 0;
              const totalHeightPx = income > 0 ? Math.max(18, Math.round((income / maxIncome) * 145)) : 8;
              const paidHeightPx =
                income > 0 ? Math.round((paid / Math.max(income, 1)) * totalHeightPx) : 0;
              const isSelected = selectedKey && String(selectedKey) === String(item.key);
              const isHovered = hoveredItem && hoveredItem.key === item.key;

              return (
                <div
                  key={item.key}
                  onMouseEnter={() => setHoveredItem(item)}
                  onMouseLeave={() => setHoveredItem(null)}
                  onClick={() => onSelectBar && onSelectBar(item)}
                  className={`flex-1 min-w-[78px] max-w-[140px] flex flex-col items-center gap-1.5 group transition-transform ${
                    onSelectBar ? "cursor-pointer" : "cursor-default"
                  }`}
                >
                  {/* Con số thu nhập trên đỉnh cột */}
                  <span
                    className={`text-[11px] font-extrabold transition-colors ${
                      isSelected || isHovered
                        ? "text-blue-600 dark:text-blue-400 scale-105"
                        : "text-slate-700 dark:text-slate-200"
                    }`}
                  >
                    {formatShortMoney(income)}
                  </span>

                  {/* Thân cột biểu đồ */}
                  <div className="w-full flex justify-center items-end h-[150px]">
                    <div
                      className={`w-10 sm:w-12 rounded-t-xl overflow-hidden flex flex-col justify-end transition-all shadow-sm ${
                        income > 0
                          ? "bg-amber-300/85 dark:bg-amber-500/40"
                          : "bg-slate-200 dark:bg-slate-700"
                      } ${
                        isSelected
                          ? "ring-2 ring-offset-2 ring-blue-600 dark:ring-offset-[#1E293B]"
                          : "group-hover:opacity-90"
                      }`}
                      style={{ height: `${totalHeightPx}px` }}
                    >
                      {income > 0 && (
                        <div
                          className={`w-full transition-all ${barColorClass}`}
                          style={{ height: `${Math.max(paidHeightPx, income === paid ? totalHeightPx : 4)}px` }}
                        />
                      )}
                    </div>
                  </div>

                  {/* Nhãn trục ngang dưới chân cột */}
                  <div className="text-center leading-tight mt-0.5">
                    <p
                      className={`text-[11px] font-bold truncate max-w-[110px] ${
                        isSelected || isHovered
                          ? "text-blue-600 dark:text-blue-400"
                          : "text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {item.shortLabel}
                    </p>
                    <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                      {item.completed_trips || 0} chuyến · {item.passengers_carried || 0} khách
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ReportsPage() {
  const { user, activeRole, setActiveRole, showToast } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const isDriverMode = activeRole === "driver";

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedDriverId, setSelectedDriverId] = useState("");
  const [personal, setPersonal] = useState(null);
  const [system, setSystem] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadReports = async (overrideDriverId = selectedDriverId, overrides = {}) => {
    const f = { dateFrom, dateTo, ...overrides };
    setLoading(true);
    try {
      const params = { date_from: f.dateFrom || undefined, date_to: f.dateTo || undefined };
      const reqs = [apiClient.get("/api/reports/personal", { params })];
      if (isAdmin) {
        reqs.push(
          apiClient.get("/api/reports/system", {
            params: {
              ...params,
              granularity: "week",
              driver_id: overrideDriverId ? Number(overrideDriverId) : undefined,
            },
          })
        );
      }
      const res = await Promise.all(reqs);
      setPersonal(res[0].data);
      if (isAdmin && res[1]) setSystem(res[1].data);
    } catch {
      showToast("Không thể tải dữ liệu thống kê", "", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isDriverMode || isAdmin) {
      loadReports(selectedDriverId);
    }
  }, [isAdmin, isDriverMode, selectedDriverId]);

  const handleExportCsv = async () => {
    try {
      const res = await apiClient.get("/api/reports/system/export.csv", {
        params: { date_from: dateFrom || undefined, date_to: dateTo || undefined },
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement("a");
      a.href = url;
      a.download = "carpooling_report.csv";
      a.click();
      window.URL.revokeObjectURL(url);
    } catch {
      showToast("Không thể xuất tệp báo cáo", "", "error");
    }
  };

  // Giới hạn: Hành khách thường không xem trang Thống kê thu nhập
  if (!isDriverMode && !isAdmin) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-8 shadow-sm border border-slate-100 dark:border-slate-700/70 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto">
            <Car className="w-7 h-7" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Thống kê thu nhập dành riêng cho Tài xế và Quản trị viên
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Bạn đang ở chế độ Hành khách. Hãy chuyển sang chế độ Tài xế để theo dõi biểu đồ thu nhập theo tuần, theo tháng và theo năm từ các chuyến xe bạn đã cầm lái.
          </p>
          <button
            type="button"
            onClick={() => setActiveRole("driver")}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-sm transition"
          >
            <Car className="w-4 h-4" />
            Chuyển sang chế độ Tài xế
          </button>
        </div>
      </div>
    );
  }

  if (loading && !personal) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-8 text-center text-sm text-slate-400">
        Đang tổng hợp biểu đồ thu nhập...
      </div>
    );
  }

  if (!personal) return null;

  const mapPeriodRows = (rows = []) =>
    rows.map((r) => ({
      key: r.period,
      shortLabel: r.short_label || r.period,
      fullLabel: r.period_label || r.period,
      total_income: r.total_income || 0,
      paid_income: r.paid_income || 0,
      unpaid_income: r.unpaid_income || 0,
      completed_trips: r.completed_trips || 0,
      total_trips: r.total_trips || 0,
      passengers_carried: r.passengers_carried || 0,
      distance_km: r.distance_km || 0,
    }));

  const personalTables = personal.driver_period_tables || { weekly: [], monthly: [], yearly: [] };
  const myWeeklyChart = mapPeriodRows(personalTables.weekly);
  const myMonthlyChart = mapPeriodRows(personalTables.monthly);
  const myYearlyChart = mapPeriodRows(personalTables.yearly);

  const systemTables = system?.period_tables || { weekly: [], monthly: [], yearly: [] };
  const sysWeeklyChart = mapPeriodRows(systemTables.weekly);
  const sysMonthlyChart = mapPeriodRows(systemTables.monthly);
  const sysYearlyChart = mapPeriodRows(systemTables.yearly);

  const driverBarItems = (system?.driver_income_table || []).map((d) => ({
    key: d.driver_id,
    shortLabel: d.full_name.split(" ").slice(-2).join(" "),
    fullLabel: `Tài xế ${d.full_name}`,
    total_income: d.total_income || 0,
    paid_income: d.paid_income || 0,
    unpaid_income: d.unpaid_income || 0,
    completed_trips: d.completed_trips || 0,
    passengers_carried: d.passengers_carried || 0,
    distance_km: d.distance_km || 0,
    rating_avg: d.rating_avg,
  }));

  const appIncome = system?.app_income_summary;
  const selectedDriverObj = system?.driver_income_table?.find(
    (d) => String(d.driver_id) === String(selectedDriverId)
  );
  const scopeTitleSuffix = selectedDriverObj
    ? `của tài xế ${selectedDriverObj.full_name}`
    : "toàn ứng dụng";

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
      {/* Thanh tiêu đề & Bộ lọc ngày */}
      <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-5 shadow-sm border border-slate-100 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-blue-600" />
              <span>Thống kê thu nhập chuyến xe của bạn</span>
            </h1>
            <span
              title="Dữ liệu bảo mật riêng tư"
              className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
            >
              <ShieldCheck className="w-4 h-4" />
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Số liệu thu nhập và quãng đường được tổng hợp tự động từ các chuyến xe đã hoàn thành hành trình.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]"
          />
          <span className="text-slate-400">đến</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A]"
          />
          <button
            onClick={() => loadReports(selectedDriverId)}
            className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold"
          >
            Xem theo ngày
          </button>
          {(dateFrom || dateTo) && (
            <button
              onClick={() => {
                setDateFrom("");
                setDateTo("");
                loadReports(selectedDriverId, { dateFrom: "", dateTo: "" });
              }}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold"
            >
              Xem tất cả
            </button>
          )}
          {isAdmin && (
            <button
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              <Download className="w-3.5 h-3.5" /> Tải báo cáo
            </button>
          )}
        </div>
      </div>

      {/* ==================== BIỂU ĐỒ THU NHẬP CÁ NHÂN CỦA TÀI XẾ ==================== */}
      <section className="space-y-5">
        <div>
          <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider">
            Hành trình đồng hành của bạn
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Cảm ơn bạn đã đồng hành cùng XeChung, chia sẻ những chuyến xe an toàn và góp phần kết nối cộng đồng trên mỗi cung đường.
          </p>
        </div>

        {/* 4 thẻ tóm tắt dành riêng cho Tài xế */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-5 shadow-sm border border-slate-100 dark:border-slate-700/70">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Tổng thu nhập của tôi
              </span>
              <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600">
                <Wallet className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl font-extrabold text-blue-600 dark:text-blue-400 mt-2">
              {personal.driver_stats.shared_cost_received.toLocaleString("vi-VN")}đ
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Đã thu {(personal.driver_stats.paid_cost_received || 0).toLocaleString("vi-VN")}đ · Chờ thu{" "}
              {(personal.driver_stats.unpaid_cost_received || 0).toLocaleString("vi-VN")}đ
            </p>
          </div>

          <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-5 shadow-sm border border-slate-100 dark:border-slate-700/70">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Chuyến xe đã hoàn thành
              </span>
              <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600">
                <Navigation className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-2">
              {personal.driver_stats.completed_trips} chuyến
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Đã đón {personal.driver_stats.passengers_carried} lượt khách đi cùng
            </p>
          </div>

          <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-5 shadow-sm border border-slate-100 dark:border-slate-700/70">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Quãng đường đã cầm lái
              </span>
              <div className="p-2 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-600">
                <Leaf className="w-4 h-4" />
              </div>
            </div>
            <p className="text-2xl font-extrabold text-teal-600 dark:text-teal-400 mt-2">
              {personal.driver_stats.km_driven || 0} km
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Góp phần giảm {personal.environmental_impact.co2_saved_kg} kg khí thải
            </p>
          </div>

          <div className="bg-white dark:bg-[#1E293B] rounded-2xl p-5 shadow-sm border border-slate-100 dark:border-slate-700/70">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Đánh giá từ hành khách
              </span>
              <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-500">
                <Star className="w-4 h-4 fill-amber-400" />
              </div>
            </div>
            {personal.rating_count > 0 ? (
              <>
                <p className="text-2xl font-extrabold text-amber-500 mt-2">
                  {personal.rating_avg} ★
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Từ {personal.rating_count} lượt nhận xét
                  {personal.driver_stats.on_time_rate != null
                    ? ` · Đúng giờ ${personal.driver_stats.on_time_rate}%`
                    : ""}
                </p>
              </>
            ) : (
              <>
                <p className="text-lg font-extrabold text-slate-400 dark:text-slate-500 mt-2">
                  Chưa có đánh giá
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Điểm uy tín sẽ hiển thị sau chuyến xe hoàn thành đầu tiên của bạn
                </p>
              </>
            )}
          </div>
        </div>

        {/* 3 Biểu đồ cột thống nhất của cá nhân Tài xế: theo tuần, theo tháng, theo năm */}
        <div className="space-y-5">
          <UnifiedIncomeBarChart
            title="Thu nhập theo tuần"
            description="Biểu đồ thu nhập cá nhân của bạn qua từng tuần hoạt động"
            icon={CalendarDays}
            accentClass="bg-blue-50 dark:bg-blue-500/15 text-blue-600"
            barColorClass="bg-blue-600"
            items={myWeeklyChart}
            emptyText="Bạn chưa có chuyến xe hoàn thành nào trong các tuần gần đây."
          />

          <UnifiedIncomeBarChart
            title="Thu nhập theo tháng"
            description="Biểu đồ thu nhập cá nhân của bạn tổng hợp theo từng tháng"
            icon={CalendarRange}
            accentClass="bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600"
            barColorClass="bg-indigo-600"
            items={myMonthlyChart}
            emptyText="Bạn chưa có chuyến xe hoàn thành nào trong các tháng gần đây."
          />

          <UnifiedIncomeBarChart
            title="Thu nhập theo năm"
            description="Biểu đồ tổng thu nhập cá nhân của bạn qua từng năm"
            icon={Calendar}
            accentClass="bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600"
            barColorClass="bg-emerald-600"
            items={myYearlyChart}
            emptyText="Bạn chưa có chuyến xe hoàn thành nào trong năm."
          />
        </div>
      </section>

      {/* ==================== BIỂU ĐỒ TOÀN ỨNG DỤNG DÀNH RIÊNG CHO QUẢN TRỊ VIÊN ==================== */}
      {isAdmin && system && (
        <section className="space-y-6 pt-6 border-t-2 border-slate-200 dark:border-slate-700">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white uppercase tracking-wide flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
                <span>Tổng thu nhập và biểu đồ toàn ứng dụng</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Dành riêng cho Quản trị viên để theo dõi tổng thu nhập của toàn ứng dụng và doanh thu của từng tài xế.
              </p>
            </div>

            {/* Bộ lọc tài xế dành cho Admin */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 font-bold text-slate-600 dark:text-slate-300">
                <Filter className="w-3.5 h-3.5 text-blue-600" /> Đang xem biểu đồ:
              </span>
              <select
                value={selectedDriverId}
                onChange={(e) => setSelectedDriverId(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1E293B] font-bold text-slate-800 dark:text-slate-100"
              >
                <option value="">Tất cả tài xế trong ứng dụng</option>
                {(system.driver_income_table || []).map((d) => (
                  <option key={d.driver_id} value={d.driver_id}>
                    Tài xế {d.full_name} ({d.total_income.toLocaleString("vi-VN")}đ)
                  </option>
                ))}
              </select>
              {selectedDriverId && (
                <button
                  onClick={() => setSelectedDriverId("")}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold"
                >
                  Xem lại toàn ứng dụng
                </button>
              )}
            </div>
          </div>

          {/* Thẻ Tổng thu nhập toàn ứng dụng */}
          {appIncome && (
            <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-emerald-600 text-white rounded-2xl p-6 shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-100">
                    Tổng thu nhập của toàn ứng dụng
                  </span>
                  <p className="text-3xl sm:text-4xl font-extrabold mt-1">
                    {appIncome.total_app_income.toLocaleString("vi-VN")}đ
                  </p>
                  <p className="text-xs text-blue-100 mt-1.5">
                    Đã xác nhận thu{" "}
                    <strong className="text-white">{appIncome.total_paid_income.toLocaleString("vi-VN")}đ</strong> ·
                    Đang chờ thu{" "}
                    <strong className="text-amber-200">
                      {appIncome.total_unpaid_income.toLocaleString("vi-VN")}đ
                    </strong>{" "}
                    · Trung bình mỗi chuyến{" "}
                    <strong className="text-white">
                      {appIncome.avg_income_per_trip.toLocaleString("vi-VN")}đ
                    </strong>
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-3 text-center bg-white/10 backdrop-blur-sm rounded-2xl p-3.5 border border-white/15">
                  <div className="px-3">
                    <p className="text-[11px] text-blue-100">Thu nhập tuần này</p>
                    <p className="text-sm sm:text-base font-extrabold mt-0.5">
                      {appIncome.current_week_income.toLocaleString("vi-VN")}đ
                    </p>
                  </div>
                  <div className="px-3 border-x border-white/15">
                    <p className="text-[11px] text-blue-100">Thu nhập tháng này</p>
                    <p className="text-sm sm:text-base font-extrabold mt-0.5">
                      {appIncome.current_month_income.toLocaleString("vi-VN")}đ
                    </p>
                  </div>
                  <div className="px-3">
                    <p className="text-[11px] text-blue-100">Thu nhập năm nay</p>
                    <p className="text-sm sm:text-base font-extrabold mt-0.5">
                      {appIncome.current_year_income.toLocaleString("vi-VN")}đ
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Biểu đồ cột so sánh thu nhập giữa các tài xế (Chạm vào cột để lọc riêng tài xế đó) */}
          <UnifiedIncomeBarChart
            title="Thu nhập theo từng tài xế"
            description="Chạm vào cột của một tài xế bất kỳ để xem riêng biểu đồ thu nhập theo tuần, theo tháng và theo năm của tài xế đó"
            icon={Users}
            accentClass="bg-amber-50 dark:bg-amber-500/15 text-amber-600"
            barColorClass="bg-amber-500"
            items={driverBarItems}
            selectedKey={selectedDriverId}
            onSelectBar={(item) =>
              setSelectedDriverId(String(selectedDriverId) === String(item.key) ? "" : String(item.key))
            }
          />

          {/* 3 Biểu đồ cột thống nhất cho Toàn ứng dụng (hoặc Tài xế đang được Admin chọn) */}
          <div className="space-y-5">
            <UnifiedIncomeBarChart
              title={`Thu nhập ${scopeTitleSuffix} theo tuần`}
              description={`Biểu đồ doanh thu ${scopeTitleSuffix} qua từng tuần`}
              icon={CalendarDays}
              accentClass="bg-blue-50 dark:bg-blue-500/15 text-blue-600"
              barColorClass="bg-blue-600"
              items={sysWeeklyChart}
            />

            <UnifiedIncomeBarChart
              title={`Thu nhập ${scopeTitleSuffix} theo tháng`}
              description={`Biểu đồ doanh thu ${scopeTitleSuffix} tổng hợp theo từng tháng`}
              icon={CalendarRange}
              accentClass="bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600"
              barColorClass="bg-indigo-600"
              items={sysMonthlyChart}
            />

            <UnifiedIncomeBarChart
              title={`Thu nhập ${scopeTitleSuffix} theo năm`}
              description={`Biểu đồ tổng doanh thu ${scopeTitleSuffix} qua từng năm`}
              icon={Calendar}
              accentClass="bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600"
              barColorClass="bg-emerald-600"
              items={sysYearlyChart}
            />
          </div>
        </section>
      )}
    </div>
  );
}
