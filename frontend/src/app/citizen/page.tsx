"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  Filter,
  Loader2,
  PlusCircle,
  User,
} from "lucide-react";
import { PriorityBadge } from "@/components/PriorityBadge";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { StatusBadge } from "@/components/StatusBadge";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/authContext";
import {
  CitizenAnalytics,
  Complaint,
  ComplaintStatus,
  IssueCategory,
  PaginationMeta,
  Priority,
} from "@/types/api";

const STATUS_OPTIONS: ComplaintStatus[] = [
  "Submitted",
  "Under Review",
  "Assigned",
  "Acknowledged",
  "In Progress",
  "Resolved - Awaiting Verification",
  "Completed",
  "Reopened",
  "Rejected",
  "Duplicate",
];

const CATEGORY_OPTIONS: IssueCategory[] = [
  "Pothole",
  "Garbage",
  "Water Leakage",
  "Streetlight Damage",
];

function CitizenDashboardContent() {
  const { user } = useAuth();
  const [analytics, setAnalytics] = useState<CitizenAnalytics | null>(null);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [priorityFilter, setPriorityFilter] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), limit: "10" });
      if (statusFilter) params.set("status", statusFilter);
      if (priorityFilter) params.set("priority", priorityFilter);
      if (categoryFilter) params.set("category", categoryFilter);

      const [analyticsRes, listRes] = await Promise.all([
        apiClient.get<{ data: CitizenAnalytics }>("/analytics/citizen"),
        apiClient.get<{ data: Complaint[]; meta?: { pagination?: PaginationMeta } }>(
          `/complaints/my?${params.toString()}`
        ),
      ]);

      setAnalytics(analyticsRes.data.data);
      setComplaints(listRes.data.data || []);
      if (listRes.data.meta?.pagination) {
        setPagination(listRes.data.meta.pagination);
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to load citizen dashboard."));
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, page, priorityFilter, statusFilter]);

  useEffect(() => {
    void fetchDashboardData();
  }, [fetchDashboardData]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Citizen Dashboard</h1>
          <p className="text-sm text-slate-600">
            Track submitted grievances, AI triage routing, and completion proof verification.
          </p>
        </div>
        <Link
          href="/citizen/submit"
          className="inline-flex items-center gap-2 rounded-xl bg-civic-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-civic-700"
        >
          <PlusCircle className="h-4 w-4" />
          Report New Issue
        </Link>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Real KPI Cards from MongoDB Aggregations */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">Total Complaints</span>
            <FileText className="h-4 w-4 text-civic-600" />
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900">
            {analytics ? analytics.totalSubmitted : "—"}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">Pending Review / Queue</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-3xl font-bold text-amber-700">
            {analytics ? analytics.pendingComplaints : "—"}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">In Progress / Verifying</span>
            <Loader2 className="h-4 w-4 text-cyan-600" />
          </div>
          <p className="mt-2 text-3xl font-bold text-cyan-700">
            {analytics ? analytics.inProgressComplaints : "—"}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase text-slate-500">Completed</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-3xl font-bold text-emerald-700">
            {analytics ? analytics.completedComplaints : "—"}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase text-slate-600">
            <Filter className="h-3.5 w-3.5" /> Filter History:
          </div>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="">All Statuses</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => {
              setPage(1);
              setCategoryFilter(e.target.value);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="">All Categories</option>
            {CATEGORY_OPTIONS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => {
              setPage(1);
              setPriorityFilter(e.target.value);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="">All Priorities</option>
            {(["High", "Medium", "Low"] as Priority[]).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          {(statusFilter || categoryFilter || priorityFilter) && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter("");
                setCategoryFilter("");
                setPriorityFilter("");
                setPage(1);
              }}
              className="text-xs font-semibold text-civic-600 hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Main Grid: Complaint List + Profile / Recent History */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-3.5">
              <h2 className="text-sm font-bold text-slate-900">
                My Submitted Complaints ({pagination.total})
              </h2>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-14 text-sm text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading your complaints...
              </div>
            ) : complaints.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-medium text-slate-700">No complaints found.</p>
                <p className="mt-1 text-xs text-slate-500">
                  Submit your first civic issue with a photo and map location to get started.
                </p>
                <Link
                  href="/citizen/submit"
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-civic-600 px-4 py-2 text-xs font-semibold text-white hover:bg-civic-700"
                >
                  <PlusCircle className="h-3.5 w-3.5" /> Report an Issue
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {complaints.map((c) => {
                  const deptName =
                    typeof c.departmentId === "object" && c.departmentId
                      ? c.departmentId.name
                      : "Pending Department Assignment";
                  return (
                    <li key={c._id} className="p-5 transition hover:bg-slate-50/70">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-slate-700">
                              {c.trackingId}
                            </span>
                            <StatusBadge status={c.status} />
                            <PriorityBadge priority={c.priority} />
                          </div>
                          <Link
                            href={`/citizen/complaints/${c._id}`}
                            className="mt-2 block text-base font-bold text-slate-900 hover:text-civic-600"
                          >
                            {c.title}
                          </Link>
                          <p className="mt-1 line-clamp-2 text-sm text-slate-600">{c.description}</p>
                        </div>
                        <Link
                          href={`/citizen/complaints/${c._id}`}
                          className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Track Details
                        </Link>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                        <span>
                          Category:{" "}
                          <strong className="text-slate-700">
                            {c.category || "Manual Review Needed"}
                          </strong>
                        </span>
                        <span>
                          Department: <strong className="text-slate-700">{deptName}</strong>
                        </span>
                        <span>Location: {c.location.address}</span>
                        <span>Submitted: {new Date(c.createdAt).toLocaleDateString()}</span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {pagination.totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs">
                <span className="text-slate-600">
                  Page {pagination.page} of {pagination.totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded border border-slate-300 px-2.5 py-1 font-medium disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded border border-slate-300 px-2.5 py-1 font-medium disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <User className="h-4 w-4 text-civic-600" /> Citizen Profile
            </h2>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate-500">Name</dt>
                <dd className="font-semibold text-slate-900">{user?.name}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Email</dt>
                <dd className="font-medium text-slate-800">{user?.email}</dd>
              </div>
              {user?.profile?.city && (
                <div className="flex justify-between">
                  <dt className="text-slate-500">City / Ward</dt>
                  <dd className="font-medium text-slate-800">
                    {user.profile.city} {user.profile.ward ? `(${user.profile.ward})` : ""}
                  </dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="text-slate-500">Language</dt>
                <dd className="font-medium uppercase text-slate-800">
                  {user?.profile?.preferredLanguage || "en"}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Recent Status Activity</h2>
            {analytics && analytics.recentStatusHistory.length > 0 ? (
              <ul className="mt-3 space-y-3">
                {analytics.recentStatusHistory.slice(0, 6).map((h) => {
                  const ref =
                    typeof h.complaintId === "object" && h.complaintId
                      ? h.complaintId.trackingId
                      : "";
                  return (
                    <li key={h._id} className="border-l-2 border-civic-500 pl-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-700">{ref}</span>
                        <StatusBadge status={h.toStatus} />
                      </div>
                      {h.remarks && <p className="mt-1 text-slate-600">{h.remarks}</p>}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-slate-500">No recent updates yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CitizenDashboardPage() {
  return (
    <ProtectedRoute allowedRoles={["citizen"]}>
      <CitizenDashboardContent />
    </ProtectedRoute>
  );
}
