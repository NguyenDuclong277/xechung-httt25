import axios from "axios";

const rawApiUrl = import.meta.env.VITE_API_URL;
const rawWsUrl = import.meta.env.VITE_WS_URL;

const sameOriginWsUrl = () =>
  typeof window !== "undefined"
    ? `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}`
    : "ws://127.0.0.1:8000";

// Khi chạy trong Docker qua Nginx Reverse Proxy (same-origin), gọi cùng nguồn /api và /ws
// Khi chạy local dev (Vite), mặc định kết nối tới Backend 127.0.0.1:8000
const API_BASE_URL =
  rawApiUrl === "same-origin" ? "" : rawApiUrl || "http://127.0.0.1:8000";
export const WS_BASE_URL =
  rawWsUrl === "same-origin" ? sameOriginWsUrl() : rawWsUrl || "ws://127.0.0.1:8000";

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
});

// Giữ token trong bộ nhớ riêng của từng Tab trình duyệt để khi mở 2 tab (1 tab Admin, 1 tab User bị khóa),
// việc tab User bị đăng xuất không làm mất token của tab Admin.
let tabMemoryToken = localStorage.getItem("carpool_jwt_token") || null;

export function setTabMemoryToken(tok) {
  tabMemoryToken = tok || null;
}

apiClient.interceptors.request.use((config) => {
  const token = tabMemoryToken || localStorage.getItem("carpool_jwt_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export default apiClient;

export function decodePolyline(encoded) {
  if (!encoded) return [];
  const coords = [];
  let index = 0, lat = 0, lng = 0;
  while (index < encoded.length) {
    for (let axis = 0; axis < 2; axis++) {
      let shift = 0, result = 0, b;
      do {
        b = encoded.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta;
      else lng += delta;
    }
    coords.push([lat / 1e5, lng / 1e5]);
  }
  return coords;
}

export function formatTimeVN(iso) {
  if (!iso) return "--:--";
  return new Date(iso).toLocaleTimeString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDateTimeVN(iso) {
  if (!iso) return "--";
  return new Date(iso).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function formatDuration(sec) {
  if (!sec && sec !== 0) return "--";
  const mins = Math.round(sec / 60);
  if (mins < 60) return `${mins} phút`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h} giờ ${m} phút` : `${h} giờ`;
}

export const PRESET_LOCATIONS = [
  { label: "Chợ Bến Thành, Quận 1, TP.HCM", lat: 10.7725, lng: 106.6980 },
  { label: "Sân bay Tân Sơn Nhất (Ga Quốc nội), Tân Bình, TP.HCM", lat: 10.8185, lng: 106.6588 },
  { label: "Vinhomes Central Park - Landmark 81, Bình Thạnh, TP.HCM", lat: 10.7950, lng: 106.7218 },
  { label: "Vinhomes Grand Park, TP. Thủ Đức, TP.HCM", lat: 10.8431, lng: 106.8399 },
  { label: "Khu Công nghệ cao TP.HCM, TP. Thủ Đức, TP.HCM", lat: 10.8551, lng: 106.7855 },
  { label: "Crescent Mall - Phú Mỹ Hưng, Quận 7, TP.HCM", lat: 10.7289, lng: 106.7192 },
  { label: "Aeon Mall Tân Phú Celadon, Tân Phú, TP.HCM", lat: 10.8015, lng: 106.6177 },
  { label: "Trung tâm TP. Thủ Dầu Một, Bình Dương", lat: 10.9804, lng: 106.6519 },
  { label: "Quảng trường Tỉnh Đồng Nai, TP. Biên Hòa, Đồng Nai", lat: 10.9460, lng: 106.8240 },
  { label: "Trung tâm TP. Tân An, Long An", lat: 10.5359, lng: 106.4136 },
  { label: "Bãi Sau - Thùy Vân, TP. Vũng Tàu, Bà Rịa - Vũng Tàu", lat: 10.3360, lng: 107.0933 },
  { label: "Trung tâm TP. Tây Ninh, Tỉnh Tây Ninh", lat: 11.3100, lng: 106.0983 },
];
