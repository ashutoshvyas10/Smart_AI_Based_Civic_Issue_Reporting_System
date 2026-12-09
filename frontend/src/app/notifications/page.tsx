"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Bell,
  CheckCheck,
  ExternalLink,
  Filter,
  Loader2,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useAuth } from "@/lib/authContext";
import { NotificationItem, PaginationMeta, UserRole } from "@/types/api";

const NOTIFICATION_TYPES = [
  "COMPLAINT_SUBMITTED",
  "COMPLAINT_ASSIGNED",
  "COMPLAINT_ACKNOWLEDGED",
  "STATUS_UPDATED",
  "COMPLETION_PROOF_UPLOADED",
  "COMPLETION_APPROVED",
  "COMPLETION_REJECTED",
  "COMPLAINT_REOPENED",
];

function getComplaintTargetPath(role: UserRole | undefined, complaintId: string): string {
  if (role === "admin") return `/admin/complaints/${complaintId}`;
  if (role === "department_officer") return `/department/complaints/${complaintId}`;
  return `/citizen/complaints/${complaintId}`;
}

function NotificationCenterContent() {
  const { user } = useAuth();
  const router = useRouter();

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 1,
  });

  const [unreadOnly, setUnreadOnly] = useState(false);
  const [typeFilter, setTypeFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "15",
      });
      if (unreadOnly) params.set("unreadOnly", "true");
      if (typeFilter) params.set("type", typeFilter);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);

      const res = await apiClient.get<{
        data: NotificationItem[];
        meta?: { unreadCount?: number; pagination?: PaginationMeta };
      }>(`/notifications?${params.toString()}`);

      setNotifications(res.data.data || []);
      setUnreadCount(res.data.meta?.unreadCount ?? 0);
      if (res.data.meta?.pagination) {
        setPagination(res.data.meta.pagination);
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, "Unable to load notifications."));
    } finally {
      setLoading(false);
    }
  }, [page, unreadOnly, typeFilter, dateFrom, dateTo]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (id: string) => {
    setError(null);
    try {
      await apiClient.patch(`/notifications/${id}/read`);
      setNotifications((prev) =>
        prev.map((item) => (item._id === id ? { ...item, isRead: true } : item))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch (err) {
      setError(extractApiErrorMessage(err));
    }
  };

  const handleMarkAllRead = async () => {
    setError(null);
    setActionBanner(null);
    try {
      await apiClient.patch("/notifications/read-all");
      setActionBanner("All notifications marked as read.");
      await loadNotifications();
    } catch (err) {
      setError(extractApiErrorMessage(err));
    }
  };

  const handleNotificationNavigate = async (n: NotificationItem) => {
    const complaintId =
      n.complaintId && typeof n.complaintId === "object"
        ? n.complaintId._id
        : typeof n.complaintId === "string"
        ? n.complaintId
        : null;

    if (!n.isRead) {
      try {
        await apiClient.patch(`/notifications/${n._id}/read`);
      } catch {
        // Proceed with navigation even if mark-read fails transiently
      }
    }

    if (complaintId) {
      router.push(getComplaintTargetPath(user?.role, complaintId));
    }
  };

  const handleResetFilters = () => {
    setPage(1);
    setUnreadOnly(false);
    setTypeFilter("");
    setDateFrom("");
    setDateTo("");
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-civic-700" />
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Notification Center
            </h1>
            <span className="rounded-full bg-civic-100 px-2.5 py-0.5 text-xs font-bold text-civic-800">
              {unreadCount} unread
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Track status transitions, department assignments, completion proof reviews, and
            reopening alerts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-civic-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-civic-800"
            >
              <CheckCheck className="h-4 w-4" />
              Mark All Read
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadNotifications()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Filters */}
      <section
        aria-label="Notification Filters"
        className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5"
      >
        <div>
          <label htmlFor="notif-type" className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700">
            <Filter className="h-3.5 w-3.5 text-slate-400" /> Event Type
          </label>
          <select
            id="notif-type"
            value={typeFilter}
            onChange={(e) => {
              setPage(1);
              setTypeFilter(e.target.value);
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
          >
            <option value="">All Event Types</option>
            {NOTIFICATION_TYPES.map((t) => (
              <option key={t} value={t}>
                {t.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="notif-from" className="mb-1 block text-xs font-semibold text-slate-700">
            From Date
          </label>
          <input
            id="notif-from"
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setPage(1);
              setDateFrom(e.target.value);
            }}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
          />
        </div>

        <div>
          <label htmlFor="notif-to" className="mb-1 block text-xs font-semibold text-slate-700">
            To Date
          </label>
          <input
            id="notif-to"
            type="date"
            value={dateTo}
            onChange={(e) => {
              setPage(1);
              setDateTo(e.target.value);
            }}
            className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-xs"
          />
        </div>

        <div className="flex items-end">
          <label className="inline-flex w-full cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(e) => {
                setPage(1);
                setUnreadOnly(e.target.checked);
              }}
              className="rounded border-slate-300 text-civic-600"
            />
            Unread Only
          </label>
        </div>

        <div className="flex items-end">
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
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
            onClick={() => void loadNotifications()}
            className="rounded-md bg-rose-100 px-2.5 py-1 text-xs font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {actionBanner && (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <span>{actionBanner}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-civic-600" />
          Loading your notifications...
        </div>
      ) : notifications.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center">
          <Bell className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-700">No notifications found</p>
          <p className="mt-1 text-xs text-slate-500">
            Adjust filters above or wait for complaint activity updates.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {notifications.map((n) => {
            const linkedComplaint =
              n.complaintId && typeof n.complaintId === "object" ? n.complaintId : null;
            const complaintId =
              linkedComplaint?._id || (typeof n.complaintId === "string" ? n.complaintId : null);

            return (
              <li
                key={n._id}
                className={`rounded-2xl border p-4 shadow-sm transition-colors ${
                  n.isRead
                    ? "border-slate-200 bg-white text-slate-700"
                    : "border-civic-200 bg-civic-50/60 text-slate-900"
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                          n.isRead
                            ? "bg-slate-100 text-slate-600"
                            : "bg-civic-700 text-white"
                        }`}
                      >
                        {n.isRead ? "Read" : "Unread"}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                        {n.type}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {new Date(n.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <h2 className="text-sm font-bold text-slate-900">{n.title}</h2>
                    <p className="text-xs text-slate-600">{n.message}</p>
                    {linkedComplaint && (
                      <p className="text-[11px] font-medium text-slate-500">
                        Complaint:{" "}
                        <span className="font-mono font-bold text-civic-700">
                          {linkedComplaint.trackingId}
                        </span>{" "}
                        — {linkedComplaint.title} ({linkedComplaint.status})
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    {!n.isRead && (
                      <button
                        type="button"
                        onClick={() => void handleMarkRead(n._id)}
                        className="rounded-lg border border-civic-300 bg-white px-3 py-1.5 text-xs font-semibold text-civic-700 hover:bg-civic-50"
                      >
                        Mark as Read
                      </button>
                    )}
                    {complaintId && (
                      <button
                        type="button"
                        onClick={() => void handleNotificationNavigate(n)}
                        className="inline-flex items-center gap-1 rounded-lg bg-civic-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-civic-800"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open Issue
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Pagination */}
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
        <span>
          Page {pagination.page} of {pagination.totalPages} ({pagination.total} notifications)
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

      <div className="text-center text-xs text-slate-500">
        <Link
          href={
            user?.role === "admin"
              ? "/admin"
              : user?.role === "department_officer"
              ? "/department"
              : "/citizen"
          }
          className="font-semibold text-civic-700 hover:underline"
        >
          Return to Dashboard
        </Link>
      </div>
    </div>
  );
}

export default function NotificationCenterPage() {
  return (
    <ProtectedRoute>
      <NotificationCenterContent />
    </ProtectedRoute>
  );
}
