import { useState, useEffect, useRef } from "react";
import apiClient, { PRESET_LOCATIONS } from "../api/client";
import { MapPin, Search, X, LocateFixed } from "lucide-react";

export default function PlaceSearchInput({
  valueLabel,
  onSelect,
  placeholder = "Nhập địa điểm, tên đường, tòa nhà...",
  accentColor = "emerald",
  allowClear = false,
  showGps = false,
}) {
  const [query, setQuery] = useState(valueLabel || "");
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const wrapRef = useRef(null);
  const skipSearchRef = useRef(false);

  useEffect(() => {
    skipSearchRef.current = true;
    setQuery(valueLabel || "");
  }, [valueLabel]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  useEffect(() => {
    if (skipSearchRef.current) {
      skipSearchRef.current = false;
      return;
    }
    const q = query.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await apiClient.get("/api/places/search", { params: { q } });
        setSuggestions(res.data || []);
      } catch {
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    }, 380);
    return () => clearTimeout(timer);
  }, [query]);

  const pick = (item) => {
    skipSearchRef.current = true;
    setQuery(item.label);
    setOpen(false);
    onSelect(item);
  };

  const handleManualChange = (e) => {
    const val = e.target.value;
    setQuery(val);
    setOpen(true);
    // Không onSelect ở đây: gõ tay chỉ cập nhật nội dung ô, phải chọn gợi ý/preset
    // thì onSelect mới nhận được object có lat/lng. Gọi onSelect({label}) trước đây
    // làm valueLabel đổi -> skipSearchRef bật -> không bao giờ gọi /api/places/search.
    if (!val.trim() && allowClear) onSelect(null);
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        let label = `Vị trí hiện tại (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
        try {
          const res = await apiClient.get("/api/places/reverse", { params: { lat, lng } });
          if (res.data?.label) label = res.data.label;
        } catch {}
        setLocating(false);
        pick({ label, lat, lng });
      },
      () => setLocating(false),
      { timeout: 8000 }
    );
  };

  return (
    <div ref={wrapRef} className="relative">
      <div className="relative flex items-center">
        <MapPin
          className={`w-4 h-4 absolute left-3 pointer-events-none ${
            accentColor === "rose" ? "text-rose-500" : "text-emerald-500"
          }`}
        />
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={handleManualChange}
          placeholder={placeholder}
          className="w-full pl-9 pr-14 py-2.5 text-sm border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-[#0F172A] text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:ring-2 focus:ring-blue-500 focus:outline-none transition"
        />
        <div className="absolute right-2 flex items-center gap-1">
          {showGps && (
            <button
              type="button"
              onClick={handleUseGps}
              disabled={locating}
              title="Dùng vị trí hiện tại của tôi"
              className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-slate-800 transition"
            >
              <LocateFixed className={`w-4 h-4 ${locating ? "animate-spin text-blue-600" : ""}`} />
            </button>
          )}
          {allowClear && query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setSuggestions([]);
                onSelect(null);
              }}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {open && (
        <div className="absolute left-0 right-0 mt-1.5 bg-white dark:bg-[#1E293B] rounded-xl border border-slate-200 dark:border-slate-700 shadow-xl z-50 max-h-64 overflow-y-auto text-xs">
          {searching && <div className="p-3 text-slate-400">Đang tìm địa chỉ...</div>}
          {suggestions.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-700/60">
              {suggestions.map((s, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => pick(s)}
                  className="w-full text-left px-3 py-2.5 hover:bg-blue-50 dark:hover:bg-slate-800 flex items-start gap-2"
                >
                  <Search className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />
                  <span className="text-slate-800 dark:text-slate-200">{s.label}</span>
                </button>
              ))}
            </div>
          )}
          <div className="bg-slate-50 dark:bg-slate-800/80 px-3 py-1.5 text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-700">
            Địa điểm phổ biến
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-700/60">
            {PRESET_LOCATIONS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => pick(p)}
                className="w-full text-left px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
