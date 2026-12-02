import { useState, useEffect, useRef } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import apiClient, { formatDateTimeVN, formatTimeVN } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { IOS_SPRING } from "../utils/iosMotion";
import {
  MessageSquare,
  Send,
  Lock,
  CheckCheck,
  ChevronLeft,
  Phone,
  Car,
  Star,
  BellRing,
  Navigation,
  Flag,
  MapPin,
  Clock,
  CheckCircle2,
  Search,
  ExternalLink,
  Play,
  FastForward,
  UserCheck,
} from "lucide-react";

const PASSENGER_QUICK_REPLIES = [
  "Mình đang đứng chờ ở điểm đón rồi ạ",
  "Bác tài tới nơi gọi hoặc nhắn mình nhé",
  "Bác tài chờ mình khoảng 3 phút nhé",
  "Mình có mang theo 1 balo nhỏ ạ",
  "Cảm ơn bác tài nhiều nhé!",
];

const DRIVER_QUICK_REPLIES = [
  "Xe chuẩn bị xuất phát, bạn chuẩn bị ra điểm đón nhé!",
  "Mình đang trên đường tới điểm đón của bạn",
  "Xe đã tới điểm đón, mình đang bật đèn chờ bạn nhé",
  "Sắp tới điểm trả khách rồi, bạn kiểm tra lại hành lý nhé",
  "Cảm ơn bạn đã đồng hành cùng chuyến xe hôm nay!",
];

function parseJourneyAlert(content = "") {
  if (!content.startsWith("[THÔNG BÁO HÀNH TRÌNH ·")) return null;
  const closeIdx = content.indexOf("]");
  if (closeIdx === -1) return null;
  const header = content.slice(1, closeIdx);
  const tag = header.split("·")[1]?.trim() || "THÔNG BÁO";
  const body = content.slice(closeIdx + 1).trim();

  if (tag.includes("CHUẨN BỊ KHỞI HÀNH")) {
    return {
      tag: "Xe chuẩn bị khởi hành",
      body,
      icon: BellRing,
      boxClass:
        "bg-amber-50/95 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/40 text-amber-950 dark:text-amber-100",
      badgeClass: "bg-amber-500 text-white",
    };
  }
  if (tag.includes("ĐÃ TỚI ĐIỂM ĐÓN")) {
    return {
      tag: "Xe đã tới điểm đón",
      body,
      icon: MapPin,
      boxClass:
        "bg-blue-50/95 dark:bg-blue-500/15 border-blue-300 dark:border-blue-500/40 text-blue-950 dark:text-blue-100",
      badgeClass: "bg-blue-600 text-white",
    };
  }
  if (tag.includes("XE ĐÃ KHỞI HÀNH")) {
    return {
      tag: "Chuyến xe đã xuất phát",
      body,
      icon: Navigation,
      boxClass:
        "bg-blue-50/95 dark:bg-blue-500/15 border-blue-300 dark:border-blue-500/40 text-blue-950 dark:text-blue-100",
      badgeClass: "bg-blue-600 text-white",
    };
  }
  if (tag.includes("CHUẨN BỊ KẾT THÚC")) {
    return {
      tag: "Xe chuẩn bị kết thúc hành trình",
      body,
      icon: Flag,
      boxClass:
        "bg-indigo-50/95 dark:bg-indigo-500/15 border-indigo-300 dark:border-indigo-500/40 text-indigo-950 dark:text-indigo-100",
      badgeClass: "bg-indigo-600 text-white",
    };
  }
  if (tag.includes("ĐÃ ĐẾN NƠI")) {
    return {
      tag: "Chuyến xe đã hoàn thành",
      body,
      icon: CheckCircle2,
      boxClass:
        "bg-emerald-50/95 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40 text-emerald-950 dark:text-emerald-100",
      badgeClass: "bg-emerald-600 text-white",
    };
  }
  if (tag.includes("KHÁCH ĐÃ RA ĐIỂM ĐÓN")) {
    return {
      tag: "Hành khách đã có mặt tại điểm đón",
      body,
      icon: UserCheck,
      boxClass:
        "bg-teal-50/95 dark:bg-teal-500/15 border-teal-300 dark:border-teal-500/40 text-teal-950 dark:text-teal-100",
      badgeClass: "bg-teal-600 text-white",
    };
  }
  if (tag.includes("KHÁCH XIN CHỜ")) {
    return {
      tag: "Hành khách xin chờ ít phút",
      body,
      icon: Clock,
      boxClass:
        "bg-amber-50/95 dark:bg-amber-500/15 border-amber-300 dark:border-amber-500/40 text-amber-950 dark:text-amber-100",
      badgeClass: "bg-amber-600 text-white",
    };
  }
  if (tag.includes("KHÁCH SẴN SÀNG XUỐNG XE")) {
    return {
      tag: "Hành khách đã sẵn sàng xuống xe",
      body,
      icon: CheckCircle2,
      boxClass:
        "bg-emerald-50/95 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40 text-emerald-950 dark:text-emerald-100",
      badgeClass: "bg-emerald-600 text-white",
    };
  }
  return {
    tag: "Thông tin đặt chỗ",
    body,
    icon: Car,
    boxClass:
      "bg-slate-100/95 dark:bg-slate-800/90 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100",
    badgeClass: "bg-slate-700 text-white",
  };
}

function cleanPreviewText(content = "") {
  const alert = parseJourneyAlert(content);
  if (alert) return `🔔 ${alert.tag}: ${alert.body}`;
  return content;
}

function getJourneyStage(conv) {
  if (!conv) return null;
  const now = Date.now();
  const depMs = conv.departure_time ? new Date(conv.departure_time).getTime() : 0;
  const diffMin = depMs ? Math.round((depMs - now) / 60000) : null;
  const prog = Number(conv.progress_pct || 0);
  const remSec = conv.remaining_duration_sec;

  if (conv.trip_status === "IN_PROGRESS") {
    if (prog >= 75 || (remSec != null && remSec <= 600)) {
      const remMin = Math.max(1, Math.round((remSec || 300) / 60));
      return {
        stepIndex: 3,
        code: "ARRIVING_SOON",
        badge: "Chuẩn bị kết thúc",
        badgeColor: "bg-indigo-600 text-white",
        bannerColor:
          "bg-indigo-50 dark:bg-indigo-500/15 border-indigo-200 dark:border-indigo-500/30 text-indigo-900 dark:text-indigo-100",
        title: `Xe chuẩn bị kết thúc hành trình (đã đi ${Math.round(prog)}% quãng đường)`,
        desc: `Còn khoảng ${remMin} phút nữa xe sẽ tới điểm trả khách ${(
          conv.dropoff_name || conv.dest_name
        ).split(",")[0]}. Hành khách vui lòng kiểm tra lại hành lý trước khi xuống xe.`,
      };
    }
    return {
      stepIndex: 2,
      code: "IN_PROGRESS",
      badge: `Đang di chuyển · ${Math.round(prog)}%`,
      badgeColor: "bg-blue-600 text-white",
      bannerColor:
        "bg-blue-50 dark:bg-blue-500/15 border-blue-200 dark:border-blue-500/30 text-blue-900 dark:text-blue-100",
      title: `Chuyến xe đang trên đường (${Math.round(prog)}% lộ trình)`,
      desc: conv.eta_at
        ? `Dự kiến đến điểm cuối lúc ${formatTimeVN(conv.eta_at)}${
            conv.pickup_eta_at ? ` · Dự kiến qua điểm đón lúc ${formatTimeVN(conv.pickup_eta_at)}` : ""
          }.`
        : "Tài xế đang di chuyển theo lộ trình đã chọn.",
    };
  }

  if (conv.trip_status in { OPEN: 1, FULL: 1 } && diffMin !== null) {
    if (diffMin >= -15 && diffMin <= 90) {
      return {
        stepIndex: 1,
        code: "DEPARTING_SOON",
        badge: "Chuẩn bị khởi hành",
        badgeColor: "bg-amber-500 text-white",
        bannerColor:
          "bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-100",
        title:
          diffMin > 0
            ? `Xe chuẩn bị khởi hành sau khoảng ${diffMin} phút nữa (${formatTimeVN(conv.departure_time)})`
            : `Đã tới giờ khởi hành dự kiến (${formatTimeVN(conv.departure_time)})`,
        desc: `Điểm đón: ${(conv.pickup_name || conv.origin_name).split(",")[0]} → Điểm trả: ${
          (conv.dropoff_name || conv.dest_name).split(",")[0]
        }. Hai bên hãy xác nhận vị trí đón trong khung chat!`,
      };
    }
    return {
      stepIndex: 0,
      code: "UPCOMING",
      badge: "Đã hẹn điểm đón",
      badgeColor: "bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
      bannerColor:
        "bg-slate-50 dark:bg-slate-800/70 border-slate-200/80 dark:border-slate-700 text-slate-800 dark:text-slate-100",
      title: `Giờ khởi hành dự kiến: ${formatDateTimeVN(conv.departure_time)}`,
      desc: `Đón tại ${(conv.pickup_name || conv.origin_name).split(",")[0]} → Trả tại ${
        (conv.dropoff_name || conv.dest_name).split(",")[0]
      }`,
    };
  }

  if (conv.trip_status === "COMPLETED") {
    return {
      stepIndex: 4,
      code: "COMPLETED",
      badge: "Đã hoàn thành",
      badgeColor: "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300",
      bannerColor:
        "bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-200/70 dark:border-emerald-500/20 text-emerald-900 dark:text-emerald-200",
      title: "Chuyến xe đã hoàn thành an toàn",
      desc: "Cảm ơn tài xế và hành khách đã đồng hành cùng nhau.",
    };
  }

  return {
    stepIndex: -1,
    code: conv.trip_status,
    badge: "Đã kết thúc",
    badgeColor: "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400",
    bannerColor:
      "bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300",
    title: "Chuyến xe đã hủy hoặc hết hạn",
    desc: "",
  };
}

export default function MessagesPage() {
  const { user, subscribeRealtime, showToast } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const initialConvId = searchParams.get("conv");

  const [conversations, setConversations] = useState([]);
  const [activeConv, setActiveConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [tabFilter, setTabFilter] = useState("all"); // all | active | done
  const [busyAction, setBusyAction] = useState(false);
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const messagesBoxRef = useRef(null);

  const loadMessagesForConv = async (convId) => {
    if (!convId) return;
    try {
      const res = await apiClient.get(`/api/conversations/${convId}/messages`);
      setMessages(res.data || []);
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, unread_count: 0 } : c))
      );
    } catch {}
  };

  const loadConversations = async (pickId = null) => {
    try {
      const res = await apiClient.get("/api/conversations");
      const list = res.data || [];
      setConversations(list);
      const targetId = pickId || activeConv?.id || initialConvId;
      if (targetId) {
        const found = list.find((c) => String(c.id) === String(targetId));
        if (found) {
          setActiveConv(found);
          if (pickId || initialConvId) setMobileShowChat(true);
          return found;
        }
      }
      if (list.length > 0) {
        setActiveConv(list[0]);
        return list[0];
      }
    } catch {}
    return null;
  };

  useEffect(() => {
    loadConversations(initialConvId);
  }, [initialConvId]);

  useEffect(() => {
    if (!activeConv?.id) return;
    loadMessagesForConv(activeConv.id);
  }, [activeConv?.id]);

  // Lắng nghe tin nhắn mới & cập nhật tiến trình/ETA xe trực tiếp trong khung chat
  useEffect(() => {
    return subscribeRealtime((evt) => {
      if (evt.type === "chat_message" && evt.message) {
        const m = evt.message;
        if (activeConv && m.conversation_id === activeConv.id) {
          setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
          if (m.receiver_id === user.id) {
            apiClient.get(`/api/conversations/${activeConv.id}/messages`).catch(() => {});
          }
        }
        loadConversations(activeConv?.id);
      } else if (
        evt.type === "messages_read" &&
        activeConv &&
        evt.conversation_id === activeConv.id
      ) {
        setMessages((prev) => prev.map((m) => ({ ...m, is_read: true })));
      } else if (evt.type === "trip_eta_update") {
        setConversations((prev) =>
          prev.map((c) =>
            c.trip_id === evt.trip_id
              ? {
                  ...c,
                  trip_status: evt.status || c.trip_status,
                  progress_pct: evt.progress_pct ?? c.progress_pct,
                  eta_at: evt.eta_at || c.eta_at,
                  remaining_duration_sec:
                    evt.remaining_duration_sec ?? c.remaining_duration_sec,
                }
              : c
          )
        );
        setActiveConv((prev) =>
          prev && prev.trip_id === evt.trip_id
            ? {
                ...prev,
                trip_status: evt.status || prev.trip_status,
                progress_pct: evt.progress_pct ?? prev.progress_pct,
                eta_at: evt.eta_at || prev.eta_at,
                remaining_duration_sec:
                  evt.remaining_duration_sec ?? prev.remaining_duration_sec,
              }
            : prev
        );
      }
    });
  }, [subscribeRealtime, activeConv?.id, user.id]);

  useEffect(() => {
    if (messagesBoxRef.current) {
      messagesBoxRef.current.scrollTop = messagesBoxRef.current.scrollHeight;
    }
  }, [messages]);

  const sendText = async (text) => {
    if (!text.trim() || !activeConv) return;
    try {
      const res = await apiClient.post(`/api/conversations/${activeConv.id}/messages`, {
        content: text.trim(),
      });
      setMessages((prev) => (prev.some((x) => x.id === res.data.id) ? prev : [...prev, res.data]));
      loadConversations(activeConv.id);
    } catch (err) {
      showToast("Không thể gửi tin nhắn", err.response?.data?.detail || "", "error");
    }
  };

  const handleSendAlert = async (alertType) => {
    if (!activeConv || busyAction) return;
    setBusyAction(true);
    try {
      const res = await apiClient.post(`/api/conversations/${activeConv.id}/trip-alert`, {
        alert_type: alertType,
      });
      setMessages((prev) => (prev.some((x) => x.id === res.data.id) ? prev : [...prev, res.data]));
      await loadConversations(activeConv.id);
      showToast("Đã gửi thẻ thông báo vào cuộc trò chuyện", "", "success");
    } catch (err) {
      showToast("Không thể phát thông báo", err.response?.data?.detail || "", "error");
    } finally {
      setBusyAction(false);
    }
  };

  // Cho phép tài xế thao tác Bắt đầu / Tiến tới gần đích / Hoàn thành chuyến ngay trong khung Chat
  const handleDriverTripAction = async (action) => {
    if (!activeConv || busyAction) return;
    setBusyAction(true);
    try {
      const tid = activeConv.trip_id;
      if (action === "start") {
        await apiClient.post(`/api/trips/${tid}/start`);
        showToast("Xe đã bắt đầu khởi hành!", "Đã gửi thông báo xuất phát vào khung chat.", "success");
      } else if (action === "simulate") {
        await apiClient.post(`/api/trips/${tid}/simulate-step`);
        showToast("Đã cập nhật tiến độ di chuyển", "", "info");
      } else if (action === "complete") {
        await apiClient.post(`/api/trips/${tid}/complete`);
        showToast("Chuyến xe đã hoàn thành!", "Đã gửi thông báo đến nơi vào khung chat.", "success");
      }
      await loadConversations(activeConv.id);
      await loadMessagesForConv(activeConv.id);
    } catch (err) {
      showToast("Không thể thực hiện thao tác", err.response?.data?.detail || "", "error");
    } finally {
      setBusyAction(false);
    }
  };

  const handleSend = (e) => {
    e.preventDefault();
    const txt = inputText;
    setInputText("");
    sendText(txt);
  };

  const filteredConversations = conversations.filter((c) => {
    const isActiveTrip = c.trip_status in { OPEN: 1, FULL: 1, IN_PROGRESS: 1 };
    if (tabFilter === "active" && !isActiveTrip) return false;
    if (tabFilter === "done" && isActiveTrip) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const nameMatch = (c.other_user?.full_name || "").toLowerCase().includes(q);
      const routeMatch =
        (c.origin_name || "").toLowerCase().includes(q) ||
        (c.dest_name || "").toLowerCase().includes(q);
      return nameMatch || routeMatch;
    }
    return true;
  });

  const activeStage = getJourneyStage(activeConv);
  const quickReplies =
    activeConv?.my_role === "DRIVER" ? DRIVER_QUICK_REPLIES : PASSENGER_QUICK_REPLIES;

  const journeySteps = [
    { idx: 0, label: "Chốt điểm đón" },
    { idx: 1, label: "Chuẩn bị khởi hành" },
    { idx: 2, label: "Đang di chuyển" },
    { idx: 3, label: "Chuẩn bị kết thúc" },
  ];

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-3 sm:py-4 w-full">
      <div className="bg-white dark:bg-[#1E293B] rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-700/70 shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12 h-[calc(100dvh-148px)] md:h-[calc(100vh-115px)] min-h-[480px] max-h-[740px]">
        {/* ==================== CỘT TRÁI: DANH SÁCH HỘI THOẠI ==================== */}
        <div
          className={`lg:col-span-4 border-r border-slate-100 dark:border-slate-700/70 flex flex-col min-h-0 h-full overflow-hidden ${
            mobileShowChat ? "hidden lg:flex" : "flex"
          }`}
        >
          <div className="p-4 border-b border-slate-100 dark:border-slate-700/70 bg-slate-50/70 dark:bg-slate-800/50 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-blue-600" />
                  <span>Trò chuyện & Thông báo chuyến xe</span>
                </h1>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Giao tiếp trực tiếp kèm cảnh báo khởi hành và kết thúc
                </p>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400">
                {conversations.length} cuộc hẹn
              </span>
            </div>

            {/* Ô tìm kiếm */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên tài xế, hành khách, tuyến đường..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Bộ lọc trạng thái với thanh trượt layoutId chuẩn iOS */}
            <div className="grid grid-cols-3 gap-1 bg-slate-200/70 dark:bg-slate-800 p-1 rounded-xl text-[11px] font-bold">
              {[
                { k: "all", l: "Tất cả" },
                { k: "active", l: "Đang đồng hành" },
                { k: "done", l: "Đã kết thúc" },
              ].map((t) => {
                const active = tabFilter === t.k;
                return (
                  <button
                    key={t.k}
                    type="button"
                    onClick={() => setTabFilter(t.k)}
                    className="relative py-1 rounded-lg transition"
                  >
                    {active && (
                      <motion.div
                        layoutId="chat-filter-pill"
                        transition={IOS_SPRING}
                        className="absolute inset-0 rounded-lg bg-white dark:bg-[#1E293B] shadow-sm"
                      />
                    )}
                    <span
                      className={`relative z-10 ${
                        active
                          ? "text-blue-600 dark:text-blue-400"
                          : "text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      {t.l}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-700/60">
            {filteredConversations.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Chưa có cuộc trò chuyện nào trong mục này.
              </div>
            ) : (
              filteredConversations.map((c) => {
                const selected = activeConv?.id === c.id;
                const stage = getJourneyStage(c);
                const initials = (c.other_user?.full_name || "U")
                  .split(" ")
                  .slice(-2)
                  .map((w) => w[0])
                  .join("")
                  .toUpperCase();

                return (
                  <div
                    key={c.id}
                    onClick={() => {
                      setActiveConv(c);
                      setMobileShowChat(true);
                    }}
                    className={`p-3.5 cursor-pointer transition ${
                      selected
                        ? "bg-blue-50/80 dark:bg-blue-500/15 border-l-4 border-l-blue-600"
                        : "hover:bg-slate-50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`w-10 h-10 rounded-2xl shrink-0 flex items-center justify-center text-xs font-extrabold text-white shadow-sm ${
                          c.my_role === "DRIVER" ? "bg-blue-600" : "bg-amber-500"
                        }`}
                      >
                        {initials}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {c.other_user?.full_name}
                            </span>
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                              {c.my_role === "DRIVER" ? "Hành khách" : "Tài xế"}
                            </span>
                          </div>
                          {c.unread_count > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold shrink-0">
                              {c.unread_count}
                            </span>
                          )}
                        </div>

                        <p className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 mt-0.5 truncate">
                          {c.origin_name.split(",")[0]} → {c.dest_name.split(",")[0]}
                        </p>

                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {stage && (
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${stage.badgeColor}`}
                            >
                              {stage.badge}
                            </span>
                          )}
                          <span className="text-[10px] text-slate-400">
                            {formatDateTimeVN(c.departure_time)}
                          </span>
                        </div>

                        {c.last_message && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-1">
                            {cleanPreviewText(c.last_message.content)}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* ==================== CỘT PHẢI: KHUNG CHAT & THÔNG BÁO HÀNH TRÌNH ==================== */}
        <div
          className={`lg:col-span-8 flex flex-col min-h-0 h-full overflow-hidden ${
            mobileShowChat ? "flex" : "hidden lg:flex"
          }`}
        >
          {activeConv ? (
            <>
              {/* Header đối phương & nút gọi điện / xem chuyến */}
              <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#1E293B]">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setMobileShowChat(false)}
                    className="lg:hidden p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center text-xs font-extrabold text-white ${
                      activeConv.my_role === "DRIVER" ? "bg-blue-600" : "bg-amber-500"
                    }`}
                  >
                    {(activeConv.other_user?.full_name || "U")
                      .split(" ")
                      .slice(-2)
                      .map((w) => w[0])
                      .join("")
                      .toUpperCase()}
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        {activeConv.other_user?.full_name}
                      </h2>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {activeConv.my_role === "DRIVER" ? "Hành khách đi cùng" : "Tài xế chuyến xe"}
                      </span>
                      <span className="text-xs font-bold text-amber-500 inline-flex items-center gap-0.5">
                        <Star className="w-3.5 h-3.5 fill-amber-400" />
                        {activeConv.my_role === "DRIVER"
                          ? activeConv.other_user?.pax_rating_avg || 5.0
                          : activeConv.other_user?.rating_avg || 5.0}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {activeConv.vehicle_info ? `${activeConv.vehicle_info} · ` : ""}
                      {activeConv.seats_booked
                        ? `Đặt ${activeConv.seats_booked} ghế (${(
                            activeConv.total_price || 0
                          ).toLocaleString("vi-VN")}đ)`
                        : "Đang trao đổi lộ trình"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {activeConv.other_phone && (
                    <a
                      href={`tel:${activeConv.other_phone}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Gọi {activeConv.other_phone}</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate(`/bookings?focus_trip=${activeConv.trip_id}`)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Chi tiết chuyến</span>
                  </button>
                </div>
              </div>

              {/* Thanh 4 mốc hành trình & Cảnh báo trực tiếp (Chuẩn bị khởi hành / Đang chạy / Chuẩn bị kết thúc) */}
              {activeStage && (
                <div className={`px-4 py-2.5 border-b space-y-2 text-xs ${activeStage.bannerColor}`}>
                  {/* 4 mốc tiến trình */}
                  {activeStage.stepIndex >= 0 && (
                    <div className="grid grid-cols-4 gap-1.5">
                      {journeySteps.map((st) => {
                        const isDone = activeStage.stepIndex > st.idx;
                        const isCurrent = activeStage.stepIndex === st.idx;
                        return (
                          <div key={st.idx} className="flex flex-col gap-1">
                            <div
                              className={`h-1.5 rounded-full transition-all ${
                                isDone
                                  ? "bg-emerald-500"
                                  : isCurrent
                                  ? activeStage.code === "DEPARTING_SOON"
                                    ? "bg-amber-500"
                                    : activeStage.code === "ARRIVING_SOON"
                                    ? "bg-indigo-600"
                                    : "bg-blue-600"
                                  : "bg-slate-200 dark:bg-slate-700"
                              }`}
                            />
                            <span
                              className={`text-[10px] font-bold truncate ${
                                isCurrent
                                  ? "text-slate-900 dark:text-white"
                                  : "text-slate-500 dark:text-slate-400"
                              }`}
                            >
                              {st.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${activeStage.badgeColor}`}
                        >
                          {activeStage.badge}
                        </span>
                        <span className="font-bold">{activeStage.title}</span>
                      </div>
                      {activeStage.desc && (
                        <p className="text-[11px] opacity-90">{activeStage.desc}</p>
                      )}
                    </div>

                    {/* Thanh tiến trình % quãng đường khi xe đang chạy */}
                    {activeConv.trip_status === "IN_PROGRESS" && (
                      <div className="w-36 sm:w-44">
                        <div className="flex justify-between text-[10px] font-bold mb-1">
                          <span>Tiến độ lộ trình</span>
                          <span>{Math.round(activeConv.progress_pct || 0)}%</span>
                        </div>
                        <div className="w-full h-2 bg-white/60 dark:bg-slate-700 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-600 rounded-full transition-all"
                            style={{
                              width: `${Math.min(100, Math.max(5, Math.round(activeConv.progress_pct || 0)))}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Thanh điều khiển & Phát thông báo hành trình ngay trong Chat (Tài xế & Hành khách) */}
              {!activeConv.is_readonly &&
                activeConv.trip_status in { OPEN: 1, FULL: 1, IN_PROGRESS: 1 } && (
                  <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-100 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2">
                    {activeConv.my_role === "DRIVER" ? (
                      <>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1 mr-1">
                            <BellRing className="w-3.5 h-3.5 text-amber-500" />
                            Thông báo nhanh:
                          </span>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => handleSendAlert("departing_soon")}
                            className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold shadow-sm transition disabled:opacity-50"
                          >
                            🔔 Báo chuẩn bị khởi hành
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => handleSendAlert("at_pickup")}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold shadow-sm transition disabled:opacity-50"
                          >
                            📍 Báo đã tới điểm đón
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => handleSendAlert("arriving_soon")}
                            className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shadow-sm transition disabled:opacity-50"
                          >
                            🏁 Báo chuẩn bị kết thúc
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {activeConv.trip_status in { OPEN: 1, FULL: 1 } ? (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => handleDriverTripAction("start")}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-sm transition disabled:opacity-50"
                            >
                              <Play className="w-3 h-3" /> Bắt đầu xuất phát
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => handleDriverTripAction("simulate")}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 text-slate-800 dark:text-slate-100 text-[11px] font-bold transition disabled:opacity-50"
                              >
                                <FastForward className="w-3 h-3" /> Di chuyển tiếp
                              </button>
                              <button
                                type="button"
                                disabled={busyAction}
                                onClick={() => handleDriverTripAction("complete")}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-sm transition disabled:opacity-50"
                              >
                                <CheckCircle2 className="w-3 h-3" /> Hoàn thành chuyến
                              </button>
                            </>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1 mr-1">
                          <BellRing className="w-3.5 h-3.5 text-blue-600" />
                          Báo nhanh cho tài xế:
                        </span>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleSendAlert("passenger_at_pickup")}
                          className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-bold shadow-sm transition disabled:opacity-50"
                        >
                          👋 Tôi đã ra điểm đón
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleSendAlert("passenger_wait_5m")}
                          className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold shadow-sm transition disabled:opacity-50"
                        >
                          ⏱️ Xin chờ 3–5 phút
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleSendAlert("passenger_ready_dropoff")}
                          className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold shadow-sm transition disabled:opacity-50"
                        >
                          🎒 Đã đủ hành lý · Sẵn sàng xuống xe
                        </button>
                      </div>
                    )}
                  </div>
                )}

              {/* Luồng tin nhắn & Thẻ thông báo hành trình */}
              <div
                ref={messagesBoxRef}
                className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-[#F8FAFC] dark:bg-[#0F172A]"
              >
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center text-xs text-slate-400 space-y-2">
                    <MessageSquare className="w-8 h-8 text-slate-300 dark:text-slate-600" />
                    <p>Hãy gửi lời chào hoặc xác nhận điểm đón thuận tiện nhất cho chuyến đi!</p>
                  </div>
                ) : (
                  messages.map((m) => {
                    const alertCard = parseJourneyAlert(m.content);
                    if (alertCard) {
                      const AlertIcon = alertCard.icon;
                      return (
                        <div key={m.id} className="my-2 flex justify-center">
                          <div
                            className={`w-full max-w-xl rounded-2xl border p-3.5 shadow-sm ${alertCard.boxClass}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${alertCard.badgeClass}`}
                              >
                                <AlertIcon className="w-3.5 h-3.5" />
                                {alertCard.tag}
                              </span>
                              <span className="text-[10px] opacity-75 inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {formatTimeVN(m.sent_at)}
                              </span>
                            </div>
                            <p className="text-xs font-medium leading-relaxed mt-2">
                              {alertCard.body}
                            </p>
                          </div>
                        </div>
                      );
                    }

                    const isMine = m.sender_id === user.id;
                    return (
                      <div key={m.id} className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
                        <div
                          className={`max-w-md rounded-2xl px-4 py-2.5 text-xs shadow-sm ${
                            isMine
                              ? "bg-blue-600 text-white rounded-br-none"
                              : "bg-white dark:bg-[#1E293B] text-slate-800 dark:text-slate-100 border border-slate-100 dark:border-slate-700 rounded-bl-none"
                          }`}
                        >
                          <p className="text-sm leading-relaxed">{m.content}</p>
                          <div
                            className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                              isMine ? "text-blue-200" : "text-slate-400"
                            }`}
                          >
                            <span>{formatTimeVN(m.sent_at)}</span>
                            {isMine && (
                              <CheckCheck
                                className={`w-3.5 h-3.5 ${
                                  m.is_read ? "text-emerald-300" : "opacity-60"
                                }`}
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Ô nhập tin nhắn & Câu trả lời nhanh theo vai trò */}
              {activeConv.is_readonly ? (
                <div className="p-3 border-t border-slate-100 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-center text-xs text-slate-500 flex items-center justify-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" /> Cuộc trò chuyện đã lưu trữ sau khi chuyến đi kết thúc.
                </div>
              ) : (
                <div className="border-t border-slate-100 dark:border-slate-700 bg-white dark:bg-[#1E293B] p-3 space-y-2">
                  {/* Câu nhắn nhanh theo vai trò Tài xế / Hành khách */}
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {quickReplies.map((qr) => (
                      <button
                        key={qr}
                        type="button"
                        onClick={() => sendText(qr)}
                        className="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap transition"
                      >
                        {qr}
                      </button>
                    ))}
                  </div>
                  <form onSubmit={handleSend} className="flex gap-2">
                    <input
                      type="text"
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      placeholder={
                        activeConv.my_role === "DRIVER"
                          ? "Nhắn cho hành khách về điểm đón, thời gian..."
                          : "Nhắn cho tài xế về vị trí đón, hành lý..."
                      }
                      className="flex-1 px-4 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A] focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition"
                    >
                      <Send className="w-4 h-4" /> Gửi
                    </button>
                  </form>
                </div>
              )}
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
              Chọn một cuộc trò chuyện bên trái để liên hệ với tài xế hoặc hành khách
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
