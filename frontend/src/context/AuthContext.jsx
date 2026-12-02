import { createContext, useContext, useState, useEffect, useRef, useCallback } from "react";
import apiClient, { WS_BASE_URL, setTabMemoryToken } from "../api/client";
import { CheckCircle2, AlertCircle, Bell } from "lucide-react";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem("carpool_user");
    return saved ? JSON.parse(saved) : null;
  });
  const [token, setToken] = useState(() => {
    const initialTok = localStorage.getItem("carpool_jwt_token") || null;
    setTabMemoryToken(initialTok);
    return initialTok;
  });
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [toast, setToast] = useState(null);

  // Chế độ vai trò: 'passenger' (Xanh dương) | 'driver' (Vàng cam)
  const [activeRole, setActiveRoleState] = useState(() => localStorage.getItem("carpool_role") || "passenger");
  const setActiveRole = (role) => {
    setActiveRoleState(role);
    localStorage.setItem("carpool_role", role);
  };

  // Chế độ Ngày / Đêm
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem("carpool_dark") === "true");
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add("dark");
    else root.classList.remove("dark");
    localStorage.setItem("carpool_dark", String(darkMode));
  }, [darkMode]);
  const toggleDarkMode = () => setDarkMode((d) => !d);

  const toastTimerRef = useRef(null);
  const showToast = useCallback((title, body = "", type = "info") => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    const id = Date.now();
    setToast({ id, title, body, type });
    toastTimerRef.current = setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 4500);
  }, []);

  const listenersRef = useRef(new Set());
  const subscribeRealtime = useCallback((fn) => {
    listenersRef.current.add(fn);
    return () => listenersRef.current.delete(fn);
  }, []);

  const loadNotifications = useCallback(async () => {
    if (!localStorage.getItem("carpool_jwt_token")) return;
    try {
      const res = await apiClient.get("/api/notifications");
      setNotifications(res.data.items);
      setUnreadNotifications(res.data.unread_count);
    } catch {}
  }, []);

  useEffect(() => {
    async function verifySession() {
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const res = await apiClient.get("/api/auth/me");
        setUser(res.data);
        localStorage.setItem("carpool_user", JSON.stringify(res.data));
        await loadNotifications();
      } catch {
        localStorage.removeItem("carpool_jwt_token");
        localStorage.removeItem("carpool_user");
        // Dọn luôn token trong bộ nhớ tab, nếu không interceptor vẫn gắn token cũ vào request sau này.
        setTabMemoryToken(null);
        setToken(null);
        setUser(null);
      } finally {
        setLoading(false);
      }
    }
    verifySession();
  }, [token, loadNotifications]);

  useEffect(() => {
    if (!token || !user) return;
    let ws;
    let closedByEffect = false;
    let pingTimer;
    let retryTimer;

    function connect() {
      ws = new WebSocket(`${WS_BASE_URL}/ws?token=${encodeURIComponent(token)}`);
      ws.onopen = () => {
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "ping" }));
        }, 25000);
      };
      ws.onmessage = (evt) => {
        try {
          const data = JSON.parse(evt.data);
          if (data.type === "account_locked") {
            closedByEffect = true;
            showToast("Tài khoản đã bị khóa", data.reason || "Phiên đăng nhập đã kết thúc.", "error");
            logout(user?.id);
            return;
          }
          if (data.type === "notification" && data.notification) {
            setNotifications((prev) => [data.notification, ...prev]);
            setUnreadNotifications((c) => c + 1);
            showToast(data.notification.title, data.notification.body || "", "info");
          }
          listenersRef.current.forEach((fn) => fn(data));
        } catch {}
      };
      ws.onclose = (evt) => {
        clearInterval(pingTimer);
        if (evt?.code === 4003) {
          closedByEffect = true;
          logout(user?.id);
          return;
        }
        if (!closedByEffect) retryTimer = setTimeout(connect, 3000);
      };
    }

    connect();
    return () => {
      closedByEffect = true;
      clearInterval(pingTimer);
      clearTimeout(retryTimer);
      if (ws) ws.close();
    };
  }, [token, user?.id, showToast]);

  const login = async (email, password) => {
    const res = await apiClient.post("/api/auth/login", { email, password });
    localStorage.setItem("carpool_jwt_token", res.data.access_token);
    localStorage.setItem("carpool_user", JSON.stringify(res.data.user));
    setTabMemoryToken(res.data.access_token);
    setToken(res.data.access_token);
    setUser(res.data.user);
    return res.data.user;
  };

  const register = async (payload) => {
    const res = await apiClient.post("/api/auth/register", payload);
    localStorage.setItem("carpool_jwt_token", res.data.access_token);
    localStorage.setItem("carpool_user", JSON.stringify(res.data.user));
    setTabMemoryToken(res.data.access_token);
    setToken(res.data.access_token);
    setUser(res.data.user);
    return res.data.user;
  };

  const logout = (onlyForUserId = null) => {
    // Nếu một tab phụ bị khóa tài khoản và tự đăng xuất, chỉ xóa localStorage nếu localStorage vẫn đang giữ đúng user đó
    try {
      const savedUser = JSON.parse(localStorage.getItem("carpool_user") || "null");
      if (!onlyForUserId || !savedUser || savedUser.id === onlyForUserId) {
        localStorage.removeItem("carpool_jwt_token");
        localStorage.removeItem("carpool_user");
      }
    } catch {
      localStorage.removeItem("carpool_jwt_token");
      localStorage.removeItem("carpool_user");
    }
    setTabMemoryToken(null);
    setToken(null);
    setUser(null);
    setNotifications([]);
    setUnreadNotifications(0);
  };

  const refreshProfile = async () => {
    if (!token) return;
    const res = await apiClient.get("/api/auth/me");
    setUser(res.data);
    localStorage.setItem("carpool_user", JSON.stringify(res.data));
  };

  const markAllNotificationsRead = async () => {
    try {
      await apiClient.post("/api/notifications/read-all");
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadNotifications(0);
    } catch {}
  };

  return (
    <AuthContext.Provider
      value={{
        user, token, loading, login, register, logout, refreshProfile,
        notifications, unreadNotifications, loadNotifications, markAllNotificationsRead,
        subscribeRealtime, activeRole, setActiveRole, darkMode, toggleDarkMode, showToast,
      }}
    >
      {children}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3.5 rounded-2xl shadow-2xl border flex items-start gap-3 transition-all ${
            toast.type === "success"
              ? "bg-emerald-900 text-white border-emerald-700"
              : toast.type === "error"
              ? "bg-rose-900 text-white border-rose-700"
              : "bg-slate-900 text-white border-slate-700"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          ) : toast.type === "error" ? (
            <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          ) : (
            <Bell className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0">
            <p className="text-xs font-bold">{toast.title}</p>
            {toast.body && <p className="text-xs text-slate-200 mt-0.5 leading-snug">{toast.body}</p>}
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
