"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpDown,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CopyCheck,
  Eye,
  FileWarning,
  Filter,
  Loader2,
  Map as MapIcon,
  MapPin,
  RefreshCw,
  Search,
  Timer,
  UserCheck,
  Wrench,
  X,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { PriorityBadge } from "@/components/PriorityBadge";
import { StatusBadge } from "@/components/StatusBadge";
import { apiClient, extractApiErrorMessage, resolveImageUrl } from "@/lib/api";
import {
  AdminAnalytics,
  AdminDepartment,
  Complaint,
  ComplaintStatus,
  DepartmentOfficerRecord,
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
  "Rejected",
  "Reopened",
  "Duplicate",
];

const CATEGORY_OPTIONS: IssueCategory[] = [
  "Pothole",
  "Garbage",
  "Water Leakage",
  "Streetlight Damage",
];

const PRIORITY_OPTIONS: Priority[] = ["Low", "Medium", "High"];

function AdminDashboardContent() {
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [departments, setDepartments] = useState<AdminDepartment[]>([]);
  const [officers, setOfficers] = useState<DepartmentOfficerRecord[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  // Filters & sorting
  const [searchInput, setSearchInput] = useState("");
  const [activeSearch, setActiveSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [manualReviewOnly, setManualReviewOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"createdAt" | "priority" | "status">("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  // Inspect & Assign modals
  const [inspectComplaint, setInspectComplaint] = useState<Complaint | null>(null);
  const [assignComplaint, setAssignComplaint] = useState<Complaint | null>(null);
  const [assignDeptId, setAssignDeptId] = useState("");
  const [assignOfficerId, setAssignOfficerId] = useState("");
  const [assignCategory, setAssignCategory] = useState<IssueCategory | "">("");
  const [assignPriority, setAssignPriority] = useState<Priority>("Medium");
  const [assignReason, setAssignReason] = useState("");
  const [assignSubmitting, setAssignSubmitting] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);

  const loadMetadata = useCallback(async () => {
    try {
      const [deptRes, officerRes] = await Promise.all([
        apiClient.get<{ data: AdminDepartment[] }>("/admin/departments"),
        apiClient.get<{ data: DepartmentOfficerRecord[] }>("/admin/officers"),
      ]);
      setDepartments(deptRes.data.data || []);
      setOfficers(officerRes.data.data || []);
    } catch {
      // Non-fatal metadata load failure handled on modal action
    }
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
        sortBy,
        sortOrder,
      });
      if (statusFilter) params.set("status", statusFilter);
      if (priorityFilter) params.set("priority", priorityFilter);
      if (categoryFilter) params.set("category", categoryFilter);
      if (manualReviewOnly) params.set("needsManualReview", "true");
      if (activeSearch) params.set("search", activeSearch);

      const [analyticsRes, complaintsRes] = await Promise.all([
        apiClient.get<{ data: AdminAnalytics }>("/analytics/admin"),
        apiClient.get<{ data: Complaint[]; meta?: { pagination?: PaginationMeta } }>(
          `/admin/complaints?${params.toString()}`
        ),
      ]);

      setAnalytics(analyticsRes.data.data);
      setComplaints(complaintsRes.data.data || []);
      if (complaintsRes.data.meta?.pagination) {
        setPagination(complaintsRes.data.meta.pagination);
      }
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, sortBy, sortOrder, statusFilter, priorityFilter, categoryFilter, manualReviewOnly, activeSearch]);

  useEffect(() => {
    void loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const openAssignModal = (c: Complaint) => {
    const currentDeptId =
      c.departmentId && typeof c.departmentId === "object"
        ? c.departmentId._id
        : typeof c.departmentId === "string"
        ? c.departmentId
        : departments.find((d) => d.isActive)?._id || "";
    const currentOfficerUserId =
      c.assignedOfficerId && typeof c.assignedOfficerId === "object"
        ? c.assignedOfficerId._id
        : typeof c.assignedOfficerId === "string"
        ? c.assignedOfficerId
        : "";

    setAssignComplaint(c);
    setAssignDeptId(currentDeptId);
    setAssignOfficerId(currentOfficerUserId);
    setAssignCategory(c.category || "");
    setAssignPriority(c.priority || "Medium");
    setAssignReason("");
    setAssignError(null);
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignComplaint) return;
    if (!assignDeptId) {
      setAssignError("Please select a target department.");
      return;
    }
    if (assignReason.trim().length < 3) {
      setAssignError("Assignment reason must be at least 3 characters.");
      return;
    }

    setAssignSubmitting(true);
    setAssignError(null);
    setBannerSuccess(null);

    try {
      const payload: Record<string, unknown> = {
        departmentId: assignDeptId,
        priority: assignPriority,
        reason: assignReason.trim(),
      };
      if (assignCategory) payload.category = assignCategory;
      if (assignOfficerId) payload.assignedOfficerId = assignOfficerId;

      await apiClient.patch(`/admin/complaints/${assignComplaint._id}/assign`, payload);
      setBannerSuccess(`Complaint ${assignComplaint.trackingId} assigned successfully.`);
      setAssignComplaint(null);
      await loadDashboard();
    } catch (err) {
      setAssignError(extractApiErrorMessage(err));
    } finally {
      setAssignSubmitting(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setActiveSearch(searchInput.trim());
  };

  const maxCategoryCount = Math.max(
    1,
    ...(analytics?.categoryDistribution.map((c) => c.count) || [1])
  );
  const maxPriorityCount = Math.max(
    1,
    ...(analytics?.priorityDistribution.map((p) => p.count) || [1])
  );
  const maxMonthlyCount = Math.max(
    1,
    ...(analytics?.monthlyTrends.map((m) => m.total) || [1])
  );

  const filteredDepartmentOfficers = officers.filter(
    (o) =>
      o.departmentId?._id === assignDeptId &&
      o.userId?.isActive !== false
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Municipal Admin Console
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Monitor city-wide grievance KPIs, AI triage flags, department SLA performance, and route complaints.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/admin/verification"
            className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-purple-700"
          >
            <ClipboardCheck className="h-4 w-4" />
            Verify Proofs ({analytics?.awaitingVerificationComplaints ?? 0})
          </Link>
          <Link
            href="/admin/map"
            className="inline-flex items-center gap-1.5 rounded-lg border border-civic-300 bg-civic-50 px-3.5 py-2 text-xs font-semibold text-civic-800 hover:bg-civic-100"
          >
            <MapIcon className="h-4 w-4" />
            City Map
          </Link>
          <Link
            href="/admin/duplicates"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <CopyCheck className="h-4 w-4" />
            Duplicates
          </Link>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>
      {error && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadDashboard()}
            className="rounded-md bg-rose-100 px-2.5 py-1 text-xs font-semibold hover:bg-rose-200"
          >
            Retry
          </button>
        </div>
      )}

      {bannerSuccess && (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <span>{bannerSuccess}</span>
          <button
            type="button"
            onClick={() => setBannerSuccess(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <section aria-label="Admin Overview Metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Total Complaints
            </span>
            <BarChart3 className="h-4 w-4 text-civic-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {analytics?.totalComplaints ?? 0}
          </p>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-amber-700">
              Pending Complaints
            </span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-amber-900">
            {analytics?.pendingComplaints ?? 0}
          </p>
        </div>

        <div className="rounded-2xl border border-cyan-200 bg-cyan-50/40 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-cyan-700">
              In Progress
            </span>
            <Wrench className="h-4 w-4 text-cyan-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-cyan-900">
            {analytics?.inProgressComplaints ?? 0}
          </p>
        </div>

        <div className="rounded-2xl border border-purple-200 bg-purple-50/40 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-purple-700">
              Awaiting Verification
            </span>
            <ClipboardCheck className="h-4 w-4 text-purple-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-purple-900">
            {analytics?.awaitingVerificationComplaints ?? 0}
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
              Completed
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-900">
            {analytics?.completedComplaints ?? 0}
          </p>
        </div>

        <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-rose-700">
              Rejected Proofs
            </span>
            <FileWarning className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-rose-900">
            {analytics?.rejectedCompletionProofs ?? 0}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:col-span-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Average Resolution Time
            </span>
            <Timer className="h-4 w-4 text-slate-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {analytics?.averageResolutionHours !== null &&
            analytics?.averageResolutionHours !== undefined
              ? `${analytics.averageResolutionHours} hrs`
              : "No completed resolutions yet"}
          </p>
        </div>
      </section>

      {/* Analytics Distributions & Monthly Trends */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">Category Distribution</h2>
          <div className="mt-4 space-y-3">
            {analytics && analytics.categoryDistribution.length > 0 ? (
              analytics.categoryDistribution.map((row) => (
                <div key={row.category}>
                  <div className="flex justify-between text-xs font-medium text-slate-700">
                    <span>{row.category}</span>
                    <span>{row.count}</span>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-civic-600"
                      style={{ width: `${Math.round((row.count / maxCategoryCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-500">No complaint category data recorded yet.</p>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">Priority Distribution</h2>
          <div className="mt-4 space-y-3">
            {analytics && analytics.priorityDistribution.length > 0 ? (
              analytics.priorityDistribution.map((row) => {
                const barColor =
                  row.priority === "High"
                    ? "bg-rose-500"
                    : row.priority === "Medium"
                    ? "bg-amber-500"
                    : "bg-emerald-500";
                return (
                  <div key={row.priority}>
                    <div className="flex justify-between text-xs font-medium text-slate-700">
                      <span>{row.priority}</span>
                      <span>{row.count}</span>
                    </div>
                    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${barColor}`}
                        style={{ width: `${Math.round((row.count / maxPriorityCount) * 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-slate-500">No priority distribution available yet.</p>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">Monthly Complaint Trends</h2>
          <div className="mt-4 space-y-3">
            {analytics && analytics.monthlyTrends.length > 0 ? (
              analytics.monthlyTrends.map((m) => (
                <div key={m.month} className="space-y-1">
                  <div className="flex justify-between text-xs font-medium text-slate-700">
                    <span>{m.month}</span>
                    <span>
                      {m.total} filed · {m.completed} completed
                    </span>
                  </div>
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full bg-civic-600"
                      style={{ width: `${Math.round((m.total / maxMonthlyCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))
            ) : (
              <p className="text-xs text-slate-500">No monthly trend data recorded yet.</p>
            )}
          </div>
        </div>
      </section>

      {/* Department Performance Table */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Department Performance</h2>
          <Link href="/admin/departments" className="text-xs font-semibold text-civic-700 hover:underline">
            Manage Departments & Routing
          </Link>
        </div>
        {analytics && analytics.departmentStats.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Department</th>
                  <th className="px-3 py-2.5 font-semibold">Total</th>
                  <th className="px-3 py-2.5 font-semibold">Pending</th>
                  <th className="px-3 py-2.5 font-semibold">In Progress</th>
                  <th className="px-3 py-2.5 font-semibold">Awaiting Verification</th>
                  <th className="px-3 py-2.5 font-semibold">Completed</th>
                  <th className="px-3 py-2.5 font-semibold">Avg Resolution</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analytics.departmentStats.map((dept) => (
                  <tr key={dept.departmentId} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-semibold text-slate-900">
                      {dept.departmentName}{" "}
                      <span className="text-[11px] font-normal text-slate-500">
                        ({dept.departmentCode})
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-medium">{dept.total}</td>
                    <td className="px-3 py-2.5 text-amber-700">{dept.pending}</td>
                    <td className="px-3 py-2.5 text-cyan-700">{dept.inProgress}</td>
                    <td className="px-3 py-2.5 text-purple-700">{dept.awaitingVerification}</td>
                    <td className="px-3 py-2.5 font-semibold text-emerald-700">{dept.completed}</td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {dept.avgResolutionHours !== null ? `${dept.avgResolutionHours} hrs` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-slate-500">No department metrics available yet.</p>
        )}
      </section>

      {/* All Complaints Queue with Search, Filters, Sorting, Pagination & Assignment */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">City-Wide Complaint Queue</h2>
            <p className="text-xs text-slate-500">
              Monitor AI classification, inspect manual-review flags, and assign or reassign departments.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
            <input
              type="checkbox"
              checked={manualReviewOnly}
              onChange={(e) => {
                setPage(1);
                setManualReviewOnly(e.target.checked);
              }}
              className="rounded border-amber-400 text-amber-600 focus:ring-amber-500"
            />
            Manual Review Flagged Only
          </label>
        </div>

        <form onSubmit={handleSearchSubmit} className="mb-4 grid grid-cols-1 gap-2.5 md:grid-cols-6">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search tracking ID, title, description..."
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs focus:border-civic-500 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by Status"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
          >
            <option value="">All Statuses</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Category"
            value={categoryFilter}
            onChange={(e) => {
              setPage(1);
              setCategoryFilter(e.target.value);
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
          >
            <option value="">All Categories</option>
            {CATEGORY_OPTIONS.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Priority"
            value={priorityFilter}
            onChange={(e) => {
              setPage(1);
              setPriorityFilter(e.target.value);
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
          >
            <option value="">All Priorities</option>
            {PRIORITY_OPTIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <select
              aria-label="Sort complaints"
              value={`${sortBy}:${sortOrder}`}
              onChange={(e) => {
                const [field, dir] = e.target.value.split(":") as [
                  "createdAt" | "priority" | "status",
                  "asc" | "desc",
                ];
                setPage(1);
                setSortBy(field);
                setSortOrder(dir);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs"
            >
              <option value="createdAt:desc">Newest First</option>
              <option value="createdAt:asc">Oldest First</option>
              <option value="status:asc">Status (A-Z)</option>
              <option value="priority:asc">Priority (High-Low/A-Z)</option>
            </select>
            <button
              type="submit"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-civic-700 px-3 py-2 text-xs font-semibold text-white hover:bg-civic-800"
            >
              <Filter className="h-3.5 w-3.5" />
              Apply
            </button>
          </div>
        </form>

        {loading ? (
          <div className="flex items-center justify-center py-12 text-sm text-slate-500">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-civic-600" />
            Loading complaint records...
          </div>
        ) : complaints.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">
            No complaints match the current filter criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Tracking & Issue</th>
                  <th className="px-3 py-2.5 font-semibold">Category & AI</th>
                  <th className="px-3 py-2.5 font-semibold">Priority</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 font-semibold">Department</th>
                  <th className="px-3 py-2.5 font-semibold">
                    <span className="inline-flex items-center gap-1">
                      Submitted <ArrowUpDown className="h-3 w-3" />
                    </span>
                  </th>
                  <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {complaints.map((c) => {
                  const deptName =
                    c.departmentId && typeof c.departmentId === "object"
                      ? c.departmentId.name
                      : "Unassigned";
                  return (
                    <tr key={c._id} className="hover:bg-slate-50">
                      <td className="max-w-xs px-3 py-3">
                        <Link
                          href={`/admin/complaints/${c._id}`}
                          className="font-mono text-[11px] font-bold text-civic-700 hover:underline"
                        >
                          {c.trackingId}
                        </Link>
                        <div className="truncate font-semibold text-slate-900">{c.title}</div>
                        <div className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-500">
                          <MapPin className="h-3 w-3 shrink-0" />
                          {c.location?.address || "Location attached"}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-900">
                          {c.category || "Pending Triage"}
                        </div>
                        {c.needsManualReview && (
                          <span className="mt-1 inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                            <AlertTriangle className="h-3 w-3" />
                            Manual Review
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <PriorityBadge priority={c.priority} />
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge status={c.status} />
                      </td>
                      <td className="px-3 py-3 text-slate-700">{deptName}</td>
                      <td className="px-3 py-3 text-slate-500">
                        {new Date(c.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setInspectComplaint(c)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Inspect
                          </button>
                          <button
                            type="button"
                            onClick={() => openAssignModal(c)}
                            className="inline-flex items-center gap-1 rounded-lg bg-civic-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-civic-800"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            Assign
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-600">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {/* Inspect Complaint Modal */}
      {inspectComplaint && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect ${inspectComplaint.trackingId}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <p className="font-mono text-xs font-bold text-civic-700">
                  {inspectComplaint.trackingId}
                </p>
                <h3 className="text-lg font-bold text-slate-900">{inspectComplaint.title}</h3>
              </div>
              <button
                type="button"
                aria-label="Close Inspect Modal"
                onClick={() => setInspectComplaint(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-sm">
              <div className="flex flex-wrap gap-2">
                <StatusBadge status={inspectComplaint.status} />
                <PriorityBadge priority={inspectComplaint.priority} />
                {inspectComplaint.isDuplicateLinked && (
                  <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-semibold text-zinc-700">
                    Linked Duplicate
                  </span>
                )}
              </div>

              <p className="text-slate-700">{inspectComplaint.description}</p>

              <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                <p className="font-semibold text-slate-900">Location</p>
                <p className="mt-0.5">{inspectComplaint.location?.address}</p>
                {inspectComplaint.location?.coordinates && (
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    Lat {inspectComplaint.location.coordinates[1]}, Lng{" "}
                    {inspectComplaint.location.coordinates[0]}
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-3 text-xs">
                <p className="font-semibold text-slate-900">AI Classification Telemetry</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-slate-500">Image Prediction:</span>{" "}
                    <strong>{inspectComplaint.aiPrediction?.imagePredictedCategory || "N/A"}</strong>{" "}
                    {inspectComplaint.aiPrediction?.imageConfidence !== null &&
                      inspectComplaint.aiPrediction?.imageConfidence !== undefined &&
                      `(${Math.round(inspectComplaint.aiPrediction.imageConfidence * 100)}%)`}
                  </div>
                  <div>
                    <span className="text-slate-500">Text Prediction:</span>{" "}
                    <strong>{inspectComplaint.aiPrediction?.textPredictedCategory || "N/A"}</strong>{" "}
                    {inspectComplaint.aiPrediction?.textConfidence !== null &&
                      inspectComplaint.aiPrediction?.textConfidence !== undefined &&
                      `(${Math.round(inspectComplaint.aiPrediction.textConfidence * 100)}%)`}
                  </div>
                  <div>
                    <span className="text-slate-500">Agreement:</span>{" "}
                    <strong className="capitalize">
                      {inspectComplaint.aiPrediction?.agreementStatus || "unavailable"}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Manual Review:</span>{" "}
                    <strong>{inspectComplaint.needsManualReview ? "Required" : "No"}</strong>
                  </div>
                </div>
                {inspectComplaint.aiPrediction?.manualReviewReasons?.length > 0 && (
                  <ul className="mt-2 list-disc pl-4 text-amber-800">
                    {inspectComplaint.aiPrediction.manualReviewReasons.map((reason, idx) => (
                      <li key={idx}>{reason}</li>
                    ))}
                  </ul>
                )}
              </div>

              {inspectComplaint.images && inspectComplaint.images.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-900">Citizen Evidence Images</p>
                  <div className="grid grid-cols-2 gap-2">
                    {inspectComplaint.images.map((img) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={img.publicId}
                        src={resolveImageUrl(img.secureUrl)}
                        alt={inspectComplaint.title}
                        className="h-36 w-full rounded-xl border border-slate-200 object-cover"
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setInspectComplaint(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = inspectComplaint;
                  setInspectComplaint(null);
                  openAssignModal(target);
                }}
                className="rounded-lg bg-civic-700 px-4 py-2 text-xs font-semibold text-white hover:bg-civic-800"
              >
                Assign / Reassign
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Assign / Reassign Modal */}
      {assignComplaint && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Assign ${assignComplaint.trackingId}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <form
            onSubmit={handleAssignSubmit}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <p className="font-mono text-xs font-bold text-civic-700">
                  {assignComplaint.trackingId}
                </p>
                <h3 className="text-base font-bold text-slate-900">Assign or Reassign Complaint</h3>
              </div>
              <button
                type="button"
                aria-label="Close Assign Modal"
                onClick={() => setAssignComplaint(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {assignError && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
                {assignError}
              </div>
            )}

            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label htmlFor="assign-dept" className="block font-semibold text-slate-700">
                  Target Department
                </label>
                <select
                  id="assign-dept"
                  value={assignDeptId}
                  onChange={(e) => {
                    setAssignDeptId(e.target.value);
                    setAssignOfficerId("");
                  }}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="">Select department</option>
                  {departments
                    .filter((d) => d.isActive)
                    .map((d) => (
                      <option key={d._id} value={d._id}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label htmlFor="assign-officer" className="block font-semibold text-slate-700">
                  Assign Officer (optional)
                </label>
                <select
                  id="assign-officer"
                  value={assignOfficerId}
                  onChange={(e) => setAssignOfficerId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="">Department queue (no specific officer)</option>
                  {filteredDepartmentOfficers.map((o) => (
                    <option key={o._id} value={o.userId._id}>
                      {o.userId.name} ({o.designation || "Field Officer"})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="assign-category" className="block font-semibold text-slate-700">
                    Issue Category
                  </label>
                  <select
                    id="assign-category"
                    value={assignCategory}
                    onChange={(e) => setAssignCategory(e.target.value as IssueCategory | "")}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="">Keep current</option>
                    {CATEGORY_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="assign-priority" className="block font-semibold text-slate-700">
                    Priority
                  </label>
                  <select
                    id="assign-priority"
                    value={assignPriority}
                    onChange={(e) => setAssignPriority(e.target.value as Priority)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    {PRIORITY_OPTIONS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="assign-reason" className="block font-semibold text-slate-700">
                  Routing / Reassignment Reason *
                </label>
                <textarea
                  id="assign-reason"
                  rows={3}
                  value={assignReason}
                  onChange={(e) => setAssignReason(e.target.value)}
                  placeholder="Explain routing override, manual review decision, or department reassignment..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  required
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setAssignComplaint(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={assignSubmitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-civic-700 px-4 py-2 text-xs font-semibold text-white hover:bg-civic-800 disabled:opacity-50"
              >
                {assignSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Confirm Assignment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <AdminShell>
      <AdminDashboardContent />
    </AdminShell>
  );
}
