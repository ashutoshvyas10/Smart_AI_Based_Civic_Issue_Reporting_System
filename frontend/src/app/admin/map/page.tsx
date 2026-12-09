"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ExternalLink,
  Filter,
  Layers,
  Loader2,
  MapPin,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { AdminComplaintMap } from "@/components/admin/AdminComplaintMap";
import { AdminShell } from "@/components/admin/AdminShell";
import { PriorityBadge } from "@/components/PriorityBadge";
import { StatusBadge } from "@/components/StatusBadge";
import { apiClient, extractApiErrorMessage, resolveImageUrl } from "@/lib/api";
import { CATEGORY_MARKER_COLORS, extractComplaintLatLng } from "@/lib/geo";
import {
  AdminDepartment,
  Complaint,
  ComplaintStatus,
  IssueCategory,
  Priority,
} from "@/types/api";

const CATEGORY_OPTIONS: IssueCategory[] = [
  "Pothole",
  "Garbage",
  "Water Leakage",
  "Streetlight Damage",
];

const PRIORITY_OPTIONS: Priority[] = ["Low", "Medium", "High"];

const STATUS_OPTIONS: ComplaintStatus[] = [
  "Submitted",
  "Under Review",
  "Assigned",
  "Acknowledged",
  "In Progress",
  "Resolved - Awaiting Verification",
  "Completed",
  "Rejected",
  "Reopened",
  "Duplicate",
];

function AdminMapContent() {
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [departments, setDepartments] = useState<AdminDepartment[]>([]);

  const [categoryFilter, setCategoryFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");

  const [selectedComplaint, setSelectedComplaint] = useState<Complaint | null>(null);
  const [invalidCount, setInvalidCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMapData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: "200" });
      if (categoryFilter) params.set("category", categoryFilter);
      if (priorityFilter) params.set("priority", priorityFilter);
      if (statusFilter) params.set("status", statusFilter);
      if (departmentFilter) params.set("departmentId", departmentFilter);

      const [complaintsRes, deptsRes] = await Promise.all([
        apiClient.get<{ data: Complaint[] }>(`/admin/complaints?${params.toString()}`),
        apiClient.get<{ data: AdminDepartment[] }>("/admin/departments"),
      ]);

      const fetched = complaintsRes.data.data || [];
      setComplaints(fetched);
      setDepartments(deptsRes.data.data || []);

      const omitted = fetched.filter((c) => !extractComplaintLatLng(c)).length;
      setInvalidCount(omitted);

      setSelectedComplaint((prev) => {
        if (!prev) return null;
        return fetched.find((c) => c._id === prev._id) || null;
      });
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, priorityFilter, statusFilter, departmentFilter]);

  useEffect(() => {
    void loadMapData();
  }, [loadMapData]);

  const handleResetFilters = () => {
    setCategoryFilter("");
    setPriorityFilter("");
    setStatusFilter("");
    setDepartmentFilter("");
    setSelectedComplaint(null);
  };

  const mappableComplaints = useMemo(
    () => complaints.filter((c) => extractComplaintLatLng(c) !== null),
    [complaints]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Interactive City-Wide Issue Map
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Geospatial overview of citizen reports across OpenStreetMap with category clustering
            and department filters.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Filters
          </button>
          <button
            type="button"
            onClick={() => void loadMapData()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-civic-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-civic-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Map
          </button>
        </div>
      </div>

      {/* Filters */}
      <section
        aria-label="Map Filters"
        className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4"
      >
        <div>
          <label htmlFor="map-cat" className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700">
            <Filter className="h-3.5 w-3.5 text-slate-400" /> Category
          </label>
          <select
            id="map-cat"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            <option value="">All Categories</option>
            {CATEGORY_OPTIONS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="map-prio" className="mb-1 block text-xs font-semibold text-slate-700">
            Priority
          </label>
          <select
            id="map-prio"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            <option value="">All Priorities</option>
            {PRIORITY_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="map-dept" className="mb-1 block text-xs font-semibold text-slate-700">
            Department
          </label>
          <select
            id="map-dept"
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d._id} value={d._id}>
                {d.name} ({d.code})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="map-status" className="mb-1 block text-xs font-semibold text-slate-700">
            Status
          </label>
          <select
            id="map-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            <option value="">All Statuses</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => void loadMapData()}
            className="rounded-md bg-rose-100 px-2.5 py-1 text-xs font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {invalidCount > 0 && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800"
        >
          <strong>{invalidCount}</strong> complaint(s) omitted from map view due to missing or
          invalid GPS coordinates.
        </div>
      )}

      {/* Map + Details Panel Grid */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            {loading ? (
              <div className="flex h-[480px] items-center justify-center text-sm text-slate-500">
                <Loader2 className="mr-2 h-5 w-5 animate-spin text-civic-600" />
                Loading OpenStreetMap markers...
              </div>
            ) : mappableComplaints.length === 0 ? (
              <div className="flex h-[320px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 text-center text-sm text-slate-500">
                <MapPin className="mb-2 h-8 w-8 text-slate-300" />
                <p className="font-semibold text-slate-700">
                  No geocoded complaints match these filters
                </p>
                <p className="mt-1 text-xs">
                  Try clearing filters or inspect complaints in the table view.
                </p>
              </div>
            ) : (
              <AdminComplaintMap
                complaints={mappableComplaints}
                selectedComplaintId={selectedComplaint?._id}
                onSelectComplaint={setSelectedComplaint}
                onInvalidCountChange={setInvalidCount}
              />
            )}
          </div>

          {/* Map Legend */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-600">
              <Layers className="h-4 w-4 text-civic-700" />
              Map Legend ({mappableComplaints.length} mapped complaints)
            </div>
            <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-700">
              {Object.entries(CATEGORY_MARKER_COLORS).map(([label, color]) => (
                <div key={label} className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-3.5 w-3.5 rounded-full border border-white shadow"
                    style={{ backgroundColor: color }}
                  />
                  <span>{label}</span>
                </div>
              ))}
              <div className="inline-flex items-center gap-1.5">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-civic-700 text-[10px] font-bold text-white">
                  3
                </span>
                <span>Clustered Markers (click to zoom in)</span>
              </div>
            </div>
            <p className="mt-2 text-[11px] text-slate-500">
              Pin border ring indicates live workflow status (amber: review, blue: assigned, cyan:
              in progress, purple: awaiting verification, emerald: completed).
            </p>
          </div>
        </div>

        {/* Complaint Details Panel */}
        <aside className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700">
            Selected Issue Details
          </h2>

          {!selectedComplaint ? (
            <div className="mt-6 rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
              <MapPin className="mx-auto mb-2 h-7 w-7 text-slate-300" />
              Click any complaint marker on the map to inspect its details, status, and route to
              the inspection page.
            </div>
          ) : (
            <div className="mt-4 space-y-4 text-xs">
              <div>
                <p className="font-mono font-bold text-civic-700">{selectedComplaint.trackingId}</p>
                <h3 className="mt-1 text-base font-bold text-slate-900">
                  {selectedComplaint.title}
                </h3>
              </div>

              <div className="flex flex-wrap gap-2">
                <StatusBadge status={selectedComplaint.status} />
                <PriorityBadge priority={selectedComplaint.priority} />
              </div>

              <dl className="space-y-2 rounded-xl bg-slate-50 p-3">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Category</dt>
                  <dd className="font-semibold text-slate-900">
                    {selectedComplaint.category || "Pending Triage"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Department</dt>
                  <dd className="text-right font-semibold text-slate-900">
                    {selectedComplaint.departmentId &&
                    typeof selectedComplaint.departmentId === "object"
                      ? selectedComplaint.departmentId.name
                      : "Unassigned"}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Submitted</dt>
                  <dd className="text-slate-700">
                    {new Date(selectedComplaint.createdAt).toLocaleString()}
                  </dd>
                </div>
                <div className="border-t border-slate-200 pt-2">
                  <dt className="text-slate-500">Address</dt>
                  <dd className="mt-0.5 text-slate-800">
                    {selectedComplaint.location?.address || "No street address recorded"}
                  </dd>
                </div>
              </dl>

              <p className="text-slate-700">{selectedComplaint.description}</p>

              {selectedComplaint.images?.[0] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={resolveImageUrl(selectedComplaint.images[0].secureUrl)}
                  alt={selectedComplaint.title}
                  className="h-36 w-full rounded-xl border border-slate-200 object-cover"
                />
              )}

              <Link
                href={`/admin/complaints/${selectedComplaint._id}`}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-civic-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-civic-800"
              >
                <ExternalLink className="h-4 w-4" />
                Open Full Complaint Inspection
              </Link>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function AdminMapPage() {
  return (
    <AdminShell>
      <AdminMapContent />
    </AdminShell>
  );
}
