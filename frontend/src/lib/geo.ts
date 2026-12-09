import { Complaint, ComplaintStatus, IssueCategory } from "@/types/api";

export const CATEGORY_MARKER_COLORS: Record<string, string> = {
  Pothole: "#d97706",
  Garbage: "#059669",
  "Water Leakage": "#0284c7",
  "Streetlight Damage": "#7c3aed",
  Unassigned: "#475569",
};

export const STATUS_RING_COLORS: Record<ComplaintStatus, string> = {
  Submitted: "#64748b",
  "Under Review": "#f59e0b",
  Assigned: "#2563eb",
  Acknowledged: "#4f46e5",
  "In Progress": "#0891b2",
  "Resolved - Awaiting Verification": "#9333ea",
  Completed: "#10b981",
  Rejected: "#e11d48",
  Reopened: "#ea580c",
  Duplicate: "#52525b",
};

export function isValidCivicCoordinates(
  lat: unknown,
  lng: unknown
): lat is number {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (lat === 0 && lng === 0) return false;
  return true;
}

export function extractComplaintLatLng(
  complaint: Complaint
): { lat: number; lng: number } | null {
  const coords = complaint.location?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const [lng, lat] = coords;
  if (!isValidCivicCoordinates(lat, lng)) return null;
  return { lat, lng };
}

export interface MapClusterItem {
  id: string;
  lat: number;
  lng: number;
  complaints: Complaint[];
}

/**
 * Deterministic zoom-aware spatial grid clustering for map markers without external native plugins.
 */
export function clusterComplaintsByZoom(
  complaints: Complaint[],
  zoom: number
): { clusters: MapClusterItem[]; invalidCount: number } {
  const validEntries: Array<{ complaint: Complaint; lat: number; lng: number }> = [];
  let invalidCount = 0;

  for (const c of complaints) {
    const pos = extractComplaintLatLng(c);
    if (!pos) {
      invalidCount += 1;
      continue;
    }
    validEntries.push({ complaint: c, lat: pos.lat, lng: pos.lng });
  }

  // At high street-level zoom (>= 15), show individual pins directly
  if (zoom >= 15) {
    return {
      clusters: validEntries.map((item) => ({
        id: item.complaint._id,
        lat: item.lat,
        lng: item.lng,
        complaints: [item.complaint],
      })),
      invalidCount,
    };
  }

  // Cell size shrinks exponentially as zoom increases
  const cellDegrees = 360 / Math.pow(2, Math.max(4, zoom)) / 4;
  const buckets = new Map<string, Array<{ complaint: Complaint; lat: number; lng: number }>>();

  for (const item of validEntries) {
    const row = Math.floor(item.lat / cellDegrees);
    const col = Math.floor(item.lng / cellDegrees);
    const key = `${row}:${col}`;
    const existing = buckets.get(key) || [];
    existing.push(item);
    buckets.set(key, existing);
  }

  const clusters: MapClusterItem[] = [];
  buckets.forEach((items, key) => {
    const avgLat = items.reduce((sum, i) => sum + i.lat, 0) / items.length;
    const avgLng = items.reduce((sum, i) => sum + i.lng, 0) / items.length;
    clusters.push({
      id: items.length === 1 ? items[0].complaint._id : `cluster-${key}`,
      lat: Number(avgLat.toFixed(6)),
      lng: Number(avgLng.toFixed(6)),
      complaints: items.map((i) => i.complaint),
    });
  });

  return { clusters, invalidCount };
}

export function getCategoryColor(category?: IssueCategory | string | null): string {
  if (!category) return CATEGORY_MARKER_COLORS.Unassigned;
  return CATEGORY_MARKER_COLORS[category] || CATEGORY_MARKER_COLORS.Unassigned;
}
