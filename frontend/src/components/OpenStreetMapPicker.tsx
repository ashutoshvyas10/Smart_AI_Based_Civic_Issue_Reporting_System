"use client";

import React, { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { LocateFixed, MapPin, Search } from "lucide-react";
import { isValidCivicCoordinates } from "@/lib/geo";

const LeafletMapInner = dynamic(() => import("./LeafletMapInner"), {
  ssr: false,
  loading: () => (
    <div className="flex h-72 w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-sm text-slate-500">
      Loading OpenStreetMap...
    </div>
  ),
});

interface OpenStreetMapPickerProps {
  latitude: number;
  longitude: number;
  address: string;
  interactive?: boolean;
  onChange?: (coords: { latitude: number; longitude: number; address?: string }) => void;
}

export function OpenStreetMapPicker({
  latitude,
  longitude,
  address,
  interactive = true,
  onChange,
}: OpenStreetMapPickerProps) {
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const lastNominatimCallRef = useRef<number>(0);

  const reverseGeocode = async (lat: number, lng: number) => {
    const now = Date.now();
    // Respect Nominatim usage policy: throttle requests to at least 1.5s apart
    if (now - lastNominatimCallRef.current < 1500) return;
    lastNominatimCallRef.current = now;

    setResolvingAddress(true);
    try {
      const email = process.env.NEXT_PUBLIC_NOMINATIM_EMAIL || "";
      const params = new URLSearchParams({
        format: "jsonv2",
        lat: String(lat),
        lon: String(lng),
        zoom: "18",
        addressdetails: "1",
        ...(email ? { email } : {}),
      });
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`, {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) throw new Error("Nominatim unavailable");
      const data = (await res.json()) as { display_name?: string };
      if (data.display_name && onChange) {
        onChange({ latitude: lat, longitude: lng, address: data.display_name });
      }
    } catch {
      setGeoStatus("Coordinates updated. Enter or refine street address manually if needed.");
    } finally {
      setResolvingAddress(false);
    }
  };

  const handleMapSelect = (lat: number, lng: number) => {
    setGeoStatus(null);
    onChange?.({ latitude: lat, longitude: lng });
  };

  const handleUseCurrentLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoStatus("Browser geolocation is not supported on this device.");
      return;
    }
    setGeoStatus("Requesting location permission...");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        onChange?.({ latitude: lat, longitude: lng });
        setGeoStatus("Captured GPS location.");
        void reverseGeocode(lat, lng);
      },
      (err) => {
        setGeoStatus(
          err.code === 1
            ? "Location permission denied. Please click the map to pin the issue location."
            : "Unable to determine GPS position. Please pick location manually on the map."
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const hasValidCoords = isValidCivicCoordinates(latitude, longitude);
  const safeLat = hasValidCoords ? latitude : 12.9716;
  const safeLng = hasValidCoords ? longitude : 77.5946;

  return (
    <div className="space-y-3">
      {interactive && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              className="inline-flex items-center gap-1.5 rounded-lg border border-civic-500 bg-civic-50 px-3 py-1.5 text-xs font-semibold text-civic-700 hover:bg-civic-100"
            >
              <LocateFixed className="h-3.5 w-3.5" />
              Use My Current Location
            </button>
            <button
              type="button"
              onClick={() => void reverseGeocode(safeLat, safeLng)}
              disabled={resolvingAddress}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Search className="h-3.5 w-3.5" />
              {resolvingAddress ? "Looking up address..." : "Lookup Address (Nominatim)"}
            </button>
          </div>
          <span className="inline-flex items-center gap-1 text-xs text-slate-500">
            <MapPin className="h-3.5 w-3.5 text-civic-600" />
            {safeLat.toFixed(5)}, {safeLng.toFixed(5)}
          </span>
        </div>
      )}

      {!interactive && !hasValidCoords ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
          <p className="font-semibold">Map preview unavailable</p>
          <p className="mt-1">
            Valid GPS coordinates were not recorded for this complaint.
            {address ? ` Address: ${address}` : ""}
          </p>
        </div>
      ) : (
        <LeafletMapInner
          latitude={safeLat}
          longitude={safeLng}
          interactive={interactive}
          onSelectPosition={handleMapSelect}
        />
      )}

      {geoStatus && <p className="text-xs text-slate-600">{geoStatus}</p>}
      {!interactive && address && hasValidCoords && (
        <p className="flex items-center gap-1.5 text-xs text-slate-600">
          <MapPin className="h-3.5 w-3.5 text-civic-600" />
          <span>
            {address} ({safeLat.toFixed(5)}, {safeLng.toFixed(5)})
          </span>
        </p>
      )}
    </div>
  );
}
