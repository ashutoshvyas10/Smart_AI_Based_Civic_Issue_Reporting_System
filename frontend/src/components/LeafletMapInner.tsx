"use client";

import React, { useEffect, useState } from "react";
import L from "leaflet";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";

interface LeafletMapInnerProps {
  latitude: number;
  longitude: number;
  interactive?: boolean;
  onSelectPosition?: (lat: number, lng: number) => void;
}

const pinIcon = L.divIcon({
  className: "civic-map-pin",
  html: `<div style="width:28px;height:28px;border-radius:9999px;background:#163f78;border:3px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:9999px;background:#ffffff;"></div></div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

function RecenterMap({ latitude, longitude }: { latitude: number; longitude: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([latitude, longitude], map.getZoom(), { animate: true });
  }, [latitude, longitude, map]);
  return null;
}

function ClickHandler({
  interactive,
  onSelectPosition,
}: {
  interactive?: boolean;
  onSelectPosition?: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(e) {
      if (interactive && onSelectPosition) {
        onSelectPosition(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)));
      }
    },
  });
  return null;
}

export default function LeafletMapInner({
  latitude,
  longitude,
  interactive = true,
  onSelectPosition,
}: LeafletMapInnerProps) {
  const [tileUnavailable, setTileUnavailable] = useState(false);
  const tileUrl =
    process.env.NEXT_PUBLIC_OSM_TILE_URL || "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

  return (
    <div className="relative">
      {tileUnavailable && (
        <div className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          External OpenStreetMap map tiles are currently unreachable. Coordinates and marker selection remain active.
        </div>
      )}
      <MapContainer
        center={[latitude, longitude]}
        zoom={15}
        scrollWheelZoom={interactive}
        className="h-72 w-full rounded-xl border border-slate-200"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url={tileUrl}
          eventHandlers={{
            tileerror: () => setTileUnavailable(true),
          }}
        />
      <RecenterMap latitude={latitude} longitude={longitude} />
      <ClickHandler interactive={interactive} onSelectPosition={onSelectPosition} />
      <Marker
        position={[latitude, longitude]}
        icon={pinIcon}
        draggable={interactive}
        eventHandlers={{
          dragend(event) {
            if (!interactive || !onSelectPosition) return;
            const pos = (event.target as L.Marker).getLatLng();
            onSelectPosition(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)));
          },
        }}
      />
    </MapContainer>
    </div>
  );
}
