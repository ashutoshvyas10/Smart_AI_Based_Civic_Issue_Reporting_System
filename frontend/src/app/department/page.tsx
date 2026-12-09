"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  ClipboardCheck,
  Filter,
  FolderKanban,
  Loader2,
  Search,
  Timer,
  UserCheck,
  Wrench,
} from "lucide-react";
import { PriorityBadge } from "@/components/PriorityBadge";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { StatusBadge } from "@/components/StatusBadge";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/authContext";
import {
  Complaint,
  ComplaintStatus,
  DepartmentAnalytics,
  IssueCategory,
  PaginationMeta,
  Priority,
} from "@/types/api";

const DEPT_STATUS_FILTERS: ComplaintStatus[] = [
  "Assigned",
  "Acknowledged",
  "In Progress",
  "Resolved - Awaiting Verification",
  "Completed",
  "Reopened",
];

const CATEGORY_OPTIONS: IssueCategory[] = [
  "Pothole",
  "Garbage",
  "Water Leakage",
  "Streetlight Damage",
];

function DepartmentDashboardContent() {
  const { user } = useAuth();
  const [analytics, setAnalytics] = useState<DepartmentAnalytics | null>(null);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  const [searchInput, setSearchInput] = useState("");
  const [activeSearch, setActiveSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [onlyAssignedToMe, setOnlyAssignedToMe] = useState(false);
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const departmentInfo =
    user?.profile?.departmentId && typeof user.profile.departmentId === "object"
      ? user.profile.departmentId
      : null;

  const fetchDepartmentData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), limit: "10" });
      if (statusFilter) params.set("status", statusFilter);
      if (priorityFilter) params.set("priority", priorityFilter);
      if (categoryFilter) params.set("category", categoryFilter);
      if (activeSearch) params.set("search", activeSearch);

      const [analyticsRes, listRes] = await Promise.all([
        apiClient.get<{ data: DepartmentAnalytics }>("/analytics/department"),
        apiClient.get<{ data: Complaint[]; meta?: { pagination?: PaginationMeta } }>(
          `/department/complaints?${params.toString()}`
        ),
      ]);

      setAnalytics(analyticsRes.data.data);
      setComplaints(listRes.data.data || []);
      if (listRes.data.meta?.pagination) {
        setPagination(listRes.data.meta.pagination);
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to load department workboard."));
    } finally {
      setLoading(false);
    }
  }, [activeSearch, categoryFilter, page, priorityFilter, statusFilter]);

  useEffect(() => {
    void fetchDepartmentData();
  }, [fetchDepartmentData]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setActiveSearch(searchInput.trim());
  };

  const visibleComplaints = onlyAssignedToMe
    ? complaints.filter((c) => {
        const officerId =
          typeof c.assignedOfficerId === "object" && c.assignedOfficerId
            ? c.assignedOfficerId._id
            : c.assignedOfficerId;
        return officerId === user?.id;
      })
    : complaints;

  const acknowledgedCount = analytics?.statusBreakdown?.["Acknowledged"] ?? 0;

  const sidebarItems: Array<{ label: string; status: string; mine?: boolean }> = [
    { label: "All Assigned", status: "" },
    { label: "Assigned to Me", status: "", mine: true },
    { label: "Pending (Assigned)", status: "Assigned" },
    { label: "Acknowledged", status: "Acknowledged" },
    { label: "In Progress", status: "In Progress" },
    { label: "Awaiting Verification", status: "Resolved - Awaiting Verification" },
    { label: "Completed", status: "Completed" },
    { label: "Reopened", status: "Reopened" },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Sidebar Navigation */}
      <aside className="space-y-4 lg:col-span-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-civic-700 text-white">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900">
                {departmentInfo?.name || "Department Workboard"}
              </p>
              <p className="text-xs text-slate-500">
                {departmentInfo?.code || "Authorized Officer"}
              </p>
            </div>
          </div>
          <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-600">
            <p className="font-semibold text-slate-800">{user?.name}</p>
            <p>{user?.profile?.designation || "Department Officer"}</p>
          </div>
        </div>

        <nav
          aria-label="Department Views"
          className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
        >
          <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Workboard Views
          </p>
          <ul className="space-y-1">
            {sidebarItems.map((item) => {
              const isActive =
                statusFilter === item.status && Boolean(item.mine) === onlyAssignedToMe;
              return (
                <li key={item.label}>
                  <button
                    type="button"
                    onClick={() => {
                      setPage(1);
                      setStatusFilter(item.status);
                      setOnlyAssignedToMe(Boolean(item.mine));
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold transition ${
                      isActive
                        ? "bg-civic-600 text-white"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span>{item.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm text-xs space-y-2">
          <p className="flex items-center gap-1.5 font-bold text-slate-900">
            <Timer className="h-4 w-4 text-civic-600" /> Resolution Metrics
          </p>
          <div className="flex justify-between text-slate-600">
            <span>Avg Resolution Time</span>
            <strong className="text-slate-900">
              {analytics?.resolutionStats.averageResolutionHours != null
                ? `${analytics.resolutionStats.averageResolutionHours} hrs`
                : "N/A"}
            </strong>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Rejected Proofs</span>
            <strong className="text-rose-700">
              {analytics ? analytics.rejectedProofsCount : "—"}
            </strong>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="space-y-6 lg:col-span-9">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Department Authority Dashboard</h1>
          <p className="text-sm text-slate-600">
            Manage complaints scoped exclusively to your department, update field progress, and
            submit mandatory completion proof.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* 6 KPI Cards from /analytics/department */}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
              <span>Total Assigned</span>
              <FolderKanban className="h-4 w-4 text-civic-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {analytics ? analytics.totalAssigned : "—"}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
              <span>Pending</span>
              <Clock className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-amber-700">
              {analytics ? analytics.pendingComplaints : "—"}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
              <span>Acknowledged</span>
              <UserCheck className="h-4 w-4 text-indigo-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-indigo-700">
              {analytics ? acknowledgedCount : "—"}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
              <span>In Progress</span>
              <Wrench className="h-4 w-4 text-cyan-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-cyan-700">
              {analytics ? analytics.inProgressComplaints : "—"}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
              <span>Awaiting Verification</span>
              <ClipboardCheck className="h-4 w-4 text-purple-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-purple-700">
              {analytics ? analytics.awaitingVerification : "—"}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase text-slate-500">
              <span>Completed</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-emerald-700">
              {analytics ? analytics.completedComplaints : "—"}
            </p>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <form onSubmit={handleSearchSubmit} className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                aria-label="Search complaints"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by Tracking ID (CMP-...) or description..."
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs focus:border-civic-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-civic-600 px-4 py-2 text-xs font-semibold text-white hover:bg-civic-700"
            >
              Search
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
              <Filter className="h-3.5 w-3.5" /> Filters:
            </span>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">All Statuses</option>
              {DEPT_STATUS_FILTERS.map((s) => (
                <option key={s} value={s}>
                  {s}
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
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">All Priorities</option>
              {(["High", "Medium", "Low"] as Priority[]).map((p) => (
                <option key={p} value={p}>
                  {p}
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
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">All Categories</option>
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {(statusFilter || priorityFilter || categoryFilter || activeSearch || onlyAssignedToMe) && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter("");
                  setPriorityFilter("");
                  setCategoryFilter("");
                  setSearchInput("");
                  setActiveSearch("");
                  setOnlyAssignedToMe(false);
                  setPage(1);
                }}
                className="text-xs font-semibold text-civic-600 hover:underline"
              >
                Reset all
              </button>
            )}
          </div>
        </div>

        {/* Complaint Table / List */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Assigned Department Queue ({pagination.total})
            </h2>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-14 text-sm text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading assigned complaints...
            </div>
          ) : visibleComplaints.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-slate-500">
              No complaints match the current department filters.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Complaint</th>
                    <th className="px-4 py-3">AI Category & Confidence</th>
                    <th className="px-4 py-3">Priority & Status</th>
                    <th className="px-4 py-3">Citizen & Location</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleComplaints.map((c) => {
                    const citizenName =
                      typeof c.citizenId === "object" && c.citizenId
                        ? c.citizenId.name
                        : "Citizen";
                    const officerId =
                      typeof c.assignedOfficerId === "object" && c.assignedOfficerId
                        ? c.assignedOfficerId._id
                        : c.assignedOfficerId;
                    const isMine = Boolean(officerId && officerId === user?.id);
                    const aiConf = c.aiPrediction.imageConfidence ?? c.aiPrediction.textConfidence;

                    return (
                      <tr key={c._id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3.5 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-slate-800">
                              {c.trackingId}
                            </span>
                            {isMine && (
                              <span className="rounded bg-civic-100 px-1.5 py-0.5 text-[10px] font-bold text-civic-700">
                                Assigned to You
                              </span>
                            )}
                          </div>
                          <p className="mt-1 font-semibold text-slate-900">{c.title}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {new Date(c.createdAt).toLocaleDateString()}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <p className="font-semibold text-slate-800">
                            {c.category || c.aiPrediction.textPredictedCategory || "Pending"}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Conf: {aiConf != null ? `${(aiConf * 100).toFixed(0)}%` : "N/A"}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 align-top space-y-1.5">
                          <div>
                            <StatusBadge status={c.status} />
                          </div>
                          <div>
                            <PriorityBadge priority={c.priority} />
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <p className="font-medium text-slate-800">{citizenName}</p>
                          <p className="mt-0.5 max-w-[200px] truncate text-[11px] text-slate-500">
                            {c.location.address}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 align-top text-right">
                          <Link
                            href={`/department/complaints/${c._id}`}
                            className="inline-flex items-center rounded-lg bg-civic-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-civic-700"
                          >
                            Inspect & Update
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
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
    </div>
  );
}

export default function DepartmentDashboardPage() {
  return (
    <ProtectedRoute allowedRoles={["department_officer"]}>
      <DepartmentDashboardContent />
    </ProtectedRoute>
  );
}
