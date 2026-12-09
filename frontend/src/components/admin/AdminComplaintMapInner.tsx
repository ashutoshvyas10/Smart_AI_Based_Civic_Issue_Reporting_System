"use client";

import React, { useEffect, useMemo, useState } from "react";
import L from "leaflet";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import {
  clusterComplaintsByZoom,
  extractComplaintLatLng,
  getCategoryColor,
  STATUS_RING_COLORS,
} from "@/lib/geo";
import { Complaint } from "@/types/api";

interface AdminComplaintMapInnerProps {
  complaints: Complaint[];
  selectedComplaintId?: string | null;
  onSelectComplaint: (complaint: Complaint) => void;
  onInvalidCountChange?: (count: number) => void;
}

function createPinIcon(complaint: Complaint, isSelected: boolean): L.DivIcon {
  const fill = getCategoryColor(complaint.category);
  const ring = STATUS_RING_COLORS[complaint.status] || "#334155";
  const size = isSelected ? 34 : 26;
  const half = size / 2;

  return L.divIcon({
    className: "admin-civic-pin",
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${fill};border:3px solid ${ring};box-shadow:0 2px 10px rgba(15,23,42,0.4);display:flex;align-items:center;justify-content:center;color:#fff;font-size:10px;font-weight:700;">${
      isSelected ? "★" : ""
    }</div>`,
    iconSize: [size, size],
    iconAnchor: [half, half],
  });
}

function createClusterIcon(count: number): L.DivIcon {
  const size = count >= 20 ? 44 : count >= 10 ? 38 : 34;
  const half = size / 2;
  return L.divIcon({
    className: "admin-civic-cluster",
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:#163f78;border:3px solid #e2e8f0;box-shadow:0 3px 12px rgba(15,23,42,0.4);display:flex;align-items:center;justify-content:center;color:#ffffff;font-size:12px;font-weight:700;">${count}</div>`,
    iconSize: [size, size],
    iconAnchor: [half, half],
  });
}

function MapController({
  complaints,
  onZoomChange,
}: {
  complaints: Complaint[];
  onZoomChange: (zoom: number) => void;
}) {
  const map = useMap();

  useMapEvents({
    zoomend() {
      onZoomChange(map.getZoom());
    },
  });

  useEffect(() => {
    const validPoints = complaints
      .map((c) => extractComplaintLatLng(c))
      .filter((p): p is { lat: number; lng: number } => p !== null);

    if (validPoints.length === 1) {
      map.setView([validPoints[0].lat, validPoints[0].lng], 14, { animate: true });
    } else if (validPoints.length > 1) {
      const bounds = L.latLngBounds(validPoints.map((p) => [p.lat, p.lng] as [number, number]));
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
    }
  }, [complaints, map]);

  return null;
}

function ClusterZoomMarker({
  lat,
  lng,
  count,
}: {
  lat: number;
  lng: number;
  count: number;
}) {
  const map = useMap();
  const icon = useMemo(() => createClusterIcon(count), [count]);

  return (
    <Marker
      position={[lat, lng]}
      icon={icon}
      eventHandlers={{
        click() {
          map.setView([lat, lng], Math.min(17, map.getZoom() + 2), { animate: true });
        },
      }}
    />
  );
}

export default function AdminComplaintMapInner({
  complaints,
  selectedComplaintId,
  onSelectComplaint,
  onInvalidCountChange,
}: AdminComplaintMapInnerProps) {
  const [zoom, setZoom] = useState(12);
  const [tileError, setTileError] = useState(false);

  const { clusters, invalidCount } = useMemo(
    () => clusterComplaintsByZoom(complaints, zoom),
    [complaints, zoom]
  );

  useEffect(() => {
    onInvalidCountChange?.(invalidCount);
  }, [invalidCount, onInvalidCountChange]);

  const tileUrl =
    process.env.NEXT_PUBLIC_OSM_TILE_URL || "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

  return (
    <div className="space-y-2">
      {tileError && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
        >
          OpenStreetMap tiles could not be loaded right now. Complaint markers and coordinates remain
          accessible.
        </div>
      )}

      <MapContainer
        center={[12.9716, 77.5946]}
        zoom={12}
        scrollWheelZoom
        className="h-[480px] w-full rounded-2xl border border-slate-200"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url={tileUrl}
          eventHandlers={{
            tileerror: () => setTileError(true),
          }}
        />
        <MapController complaints={complaints} onZoomChange={setZoom} />

        {clusters.map((cluster) => {
          if (cluster.complaints.length > 1) {
            return (
              <ClusterZoomMarker
                key={cluster.id}
                lat={cluster.lat}
                lng={cluster.lng}
                count={cluster.complaints.length}
              />
            );
          }

          const complaint = cluster.complaints[0];
          const isSelected = complaint._id === selectedComplaintId;
          return (
            <Marker
              key={complaint._id}
              position={[cluster.lat, cluster.lng]}
              icon={createPinIcon(complaint, isSelected)}
              eventHandlers={{
                click() {
                  onSelectComplaint(complaint);
                },
              }}
            />
          );
        })}
      </MapContainer>
    </div>
  );
}
