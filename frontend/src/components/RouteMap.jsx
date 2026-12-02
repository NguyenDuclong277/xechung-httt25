import React, { useEffect } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import { decodePolyline } from "../api/client";

const makeIcon = (bg, label, size = 28) =>
  L.divIcon({
    className: "custom-div-icon",
    html: `<div style="background:${bg};color:white;font-weight:700;font-size:11px;width:${size}px;height:${size}px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.35);">${label}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });

const originIcon = makeIcon("#10b981", "ĐI");
const destIcon = makeIcon("#ef4444", "ĐẾN");
const carIcon = makeIcon("#2563eb", "XE", 32);

function FitBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    if (points && points.length >= 2) {
      map.fitBounds(L.latLngBounds(points), { padding: [35, 35], maxZoom: 14 });
    } else if (points && points.length === 1) {
      map.setView(points[0], 13);
    }
  }, [JSON.stringify(points), map]);
  return null;
}

function MapClickHandler({ onMapClick }) {
  useMapEvents({
    click(e) {
      if (onMapClick) onMapClick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

export default function RouteMap({
  trips = [],
  selectedTrip = null,
  pickerOrigin = null,
  pickerDest = null,
  alternativeRoutes = [],
  selectedRouteIndex = 0,
  onSelectRoute = null,
  livePosition = null,
  onMapClick = null,
  height = "430px",
}) {
  const defaultCenter = [10.7769, 106.7009]; // Trung tâm TP.HCM

  let fitPoints = [];
  if (pickerOrigin && pickerDest) {
    fitPoints = [
      [pickerOrigin.lat, pickerOrigin.lng],
      [pickerDest.lat, pickerDest.lng],
    ];
  } else if (selectedTrip) {
    const poly = decodePolyline(selectedTrip.route_polyline);
    fitPoints = poly.length >= 2 ? [poly[0], poly[Math.floor(poly.length / 2)], poly[poly.length - 1]] : [
      [selectedTrip.origin_lat, selectedTrip.origin_lng],
      [selectedTrip.dest_lat, selectedTrip.dest_lng],
    ];
  } else if (trips.length > 0) {
    fitPoints = [
      [trips[0].origin_lat, trips[0].origin_lng],
      [trips[0].dest_lat, trips[0].dest_lng],
    ];
  }

  return (
    <div style={{ height }} className="w-full rounded-xl overflow-hidden border border-slate-200 shadow-sm relative">
      <MapContainer center={defaultCenter} zoom={11} scrollWheelZoom={true} className="h-full w-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {fitPoints.length > 0 && <FitBounds points={fitPoints} />}
        {onMapClick && <MapClickHandler onMapClick={onMapClick} />}

        {/* Chế độ đăng chuyến: vẽ các tuyến đường thay thế OSRM */}
        {pickerOrigin && (
          <Marker position={[pickerOrigin.lat, pickerOrigin.lng]} icon={originIcon}>
            <Popup><strong>Điểm xuất phát:</strong><br />{pickerOrigin.label || pickerOrigin.name}</Popup>
          </Marker>
        )}
        {pickerDest && (
          <Marker position={[pickerDest.lat, pickerDest.lng]} icon={destIcon}>
            <Popup><strong>Điểm đến:</strong><br />{pickerDest.label || pickerDest.name}</Popup>
          </Marker>
        )}
        {alternativeRoutes.length > 0 ? (
          alternativeRoutes.map((rt, idx) => {
            const pts = decodePolyline(rt.polyline);
            const active = idx === selectedRouteIndex;
            return (
              <Polyline
                key={idx}
                positions={pts}
                eventHandlers={onSelectRoute ? { click: () => onSelectRoute(idx) } : undefined}
                pathOptions={{
                  color: active ? "#2563eb" : "#94a3b8",
                  weight: active ? 6 : 4,
                  opacity: active ? 0.95 : 0.65,
                  dashArray: active ? undefined : "6, 6",
                }}
              />
            );
          })
        ) : (
          pickerOrigin && pickerDest && (
            <Polyline
              positions={[[pickerOrigin.lat, pickerOrigin.lng], [pickerDest.lat, pickerDest.lng]]}
              pathOptions={{ color: "#2563eb", weight: 4, dashArray: "8, 6" }}
            />
          )
        )}

        {/* Chế độ hiển thị chuyến xe */}
        {!pickerOrigin &&
          (selectedTrip ? [selectedTrip] : trips).map((t) => {
            const pts = decodePolyline(t.route_polyline);
            const positions = pts.length >= 2 ? pts : [[t.origin_lat, t.origin_lng], [t.dest_lat, t.dest_lng]];
            return (
              <React.Fragment key={t.id}>
                <Marker position={[t.origin_lat, t.origin_lng]} icon={originIcon}>
                  <Popup>
                    <div className="text-xs">
                      <p className="font-bold text-emerald-700">Điểm đi: {t.origin_name}</p>
                      <p className="text-slate-600">Tài xế: {t.driver?.full_name}</p>
                      <p className="font-semibold text-blue-600">{t.price_per_seat?.toLocaleString("vi-VN")} đ/ghế</p>
                    </div>
                  </Popup>
                </Marker>
                <Marker position={[t.dest_lat, t.dest_lng]} icon={destIcon}>
                  <Popup>
                    <div className="text-xs">
                      <p className="font-bold text-rose-700">Điểm đến: {t.dest_name}</p>
                      <p className="text-slate-600">Quãng đường: ~{t.distance_km} km</p>
                    </div>
                  </Popup>
                </Marker>
                <Polyline
                  positions={positions}
                  pathOptions={{
                    color: selectedTrip && selectedTrip.id === t.id ? "#2563eb" : "#6366f1",
                    weight: selectedTrip && selectedTrip.id === t.id ? 5 : 3,
                    opacity: selectedTrip && selectedTrip.id === t.id ? 0.92 : 0.6,
                  }}
                />
              </React.Fragment>
            );
          })}

        {/* Vị trí xe đang chạy realtime */}
        {livePosition && livePosition.lat && livePosition.lng && (
          <Marker position={[livePosition.lat, livePosition.lng]} icon={carIcon}>
            <Popup>
              <div className="text-xs">
                <p className="font-bold text-blue-700">Vị trí xe hiện tại</p>
                <p>Tiến độ: {livePosition.progress_pct ?? 0}%</p>
              </div>
            </Popup>
          </Marker>
        )}
      </MapContainer>
    </div>
  );
}
