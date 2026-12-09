"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ExternalLink,
  Eye,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  ShieldBan,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { PriorityBadge } from "@/components/PriorityBadge";
import { StatusBadge } from "@/components/StatusBadge";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import {
  AdminCitizenDetailResponse,
  AdminCitizenRecord,
  PaginationMeta,
} from "@/types/api";

function AdminCitizensContent() {
  const [citizens, setCitizens] = useState<AdminCitizenRecord[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 1,
  });

  const [searchInput, setSearchInput] = useState("");
  const [activeSearch, setActiveSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | "true" | "false">("");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Detail modal state
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<AdminCitizenDetailResponse | null>(null);

  // Suspension / Activation confirmation dialog state
  const [statusModal, setStatusModal] = useState<{
    citizen: AdminCitizenRecord;
    targetActive: boolean;
  } | null>(null);
  const [statusReason, setStatusReason] = useState("");
  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const loadCitizens = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "15",
      });
      if (activeSearch) params.set("search", activeSearch);
      if (statusFilter) params.set("isActive", statusFilter);

      const res = await apiClient.get<{
        data: AdminCitizenRecord[];
        meta?: { pagination?: PaginationMeta };
      }>(`/admin/citizens?${params.toString()}`);

      setCitizens(res.data.data || []);
      if (res.data.meta?.pagination) {
        setPagination(res.data.meta.pagination);
      }
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, activeSearch, statusFilter]);

  useEffect(() => {
    void loadCitizens();
  }, [loadCitizens]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setActiveSearch(searchInput.trim());
  };

  const openDetailModal = async (citizenId: string) => {
    setDetailLoading(true);
    setDetailData(null);
    setError(null);
    try {
      const res = await apiClient.get<{ data: AdminCitizenDetailResponse }>(
        `/admin/citizens/${citizenId}`
      );
      setDetailData(res.data.data);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setDetailLoading(false);
    }
  };

  const openStatusConfirmModal = (citizen: AdminCitizenRecord) => {
    setStatusModal({ citizen, targetActive: !citizen.isActive });
    setStatusReason("");
    setStatusError(null);
  };

  const handleConfirmStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusModal) return;

    if (statusReason.trim().length > 0 && statusReason.trim().length < 3) {
      setStatusError("Reason must be at least 3 characters if provided.");
      return;
    }

    setStatusSubmitting(true);
    setStatusError(null);
    setSuccessBanner(null);

    try {
      const res = await apiClient.patch<{ message?: string }>(
        `/admin/citizens/${statusModal.citizen._id}/status`,
        {
          isActive: statusModal.targetActive,
          reason: statusReason.trim() || undefined,
        }
      );

      setSuccessBanner(
        res.data.message ||
          (statusModal.targetActive
            ? `Citizen ${statusModal.citizen.name} activated.`
            : `Citizen ${statusModal.citizen.name} suspended. Complaint history preserved.`)
      );
      setStatusModal(null);
      await loadCitizens();
    } catch (err) {
      setStatusError(extractApiErrorMessage(err));
    } finally {
      setStatusSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Citizen Account Management
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Search citizen profiles, inspect submitted grievance histories, and suspend or
            reactivate accounts safely.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadCitizens()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {/* Search & Filter */}
      <form
        onSubmit={handleSearchSubmit}
        className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-4"
      >
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by name, email, phone, ward, city..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-xs focus:border-civic-500 focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by account status"
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value as "" | "true" | "false");
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
        >
          <option value="">All Accounts</option>
          <option value="true">Active Only</option>
          <option value="false">Suspended Only</option>
        </select>

        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-civic-700 px-4 py-2 text-xs font-semibold text-white hover:bg-civic-800"
        >
          <Filter className="h-3.5 w-3.5" />
          Search Citizens
        </button>
      </form>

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
            onClick={() => void loadCitizens()}
            className="rounded-md bg-rose-100 px-2.5 py-1 text-xs font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {successBanner && (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <span>{successBanner}</span>
          <button
            type="button"
            onClick={() => setSuccessBanner(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-civic-600" />
          Loading citizen directory...
        </div>
      ) : citizens.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center">
          <Users className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-700">No citizens match this query</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Citizen</th>
                <th className="px-4 py-3 font-semibold">Location / Ward</th>
                <th className="px-4 py-3 font-semibold">Complaints</th>
                <th className="px-4 py-3 font-semibold">Account Status</th>
                <th className="px-4 py-3 font-semibold">Joined</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {citizens.map((c) => (
                <tr key={c._id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{c.name}</div>
                    <div className="text-[11px] text-slate-500">{c.email}</div>
                    {c.phone && <div className="text-[11px] text-slate-500">{c.phone}</div>}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    <div>
                      {[c.profile?.ward, c.profile?.city].filter(Boolean).join(" · ") || "—"}
                    </div>
                    {c.profile?.address && (
                      <div className="max-w-xs truncate text-[11px] text-slate-500">
                        {c.profile.address}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-900">{c.complaintsCount}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        c.isActive
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      {c.isActive ? "Active" : "Suspended"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-500">
                    {new Date(c.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => void openDetailModal(c._id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Profile & History
                      </button>
                      <button
                        type="button"
                        onClick={() => openStatusConfirmModal(c)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                          c.isActive
                            ? "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                            : "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        }`}
                      >
                        {c.isActive ? (
                          <>
                            <ShieldBan className="h-3.5 w-3.5" /> Deactivate
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="h-3.5 w-3.5" /> Activate
                          </>
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
        <span>
          Page {pagination.page} of {pagination.totalPages} ({pagination.total} citizens)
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

      {/* Citizen Profile & Complaint History Modal */}
      {(detailLoading || detailData) && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Citizen Profile and Complaint History"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {detailData?.citizen.name || "Loading Citizen Profile..."}
                </h3>
                <p className="text-xs text-slate-500">{detailData?.citizen.email}</p>
              </div>
              <button
                type="button"
                aria-label="Close Citizen Profile Modal"
                onClick={() => {
                  setDetailData(null);
                  setDetailLoading(false);
                }}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {detailLoading || !detailData ? (
              <div className="flex items-center justify-center py-12 text-xs text-slate-500">
                <Loader2 className="mr-2 h-5 w-5 animate-spin text-civic-600" />
                Loading profile and complaint history...
              </div>
            ) : (
              <div className="mt-4 space-y-4 text-xs">
                <dl className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-500">Account Status</dt>
                    <dd className="mt-0.5 font-semibold text-slate-900">
                      {detailData.citizen.isActive ? "Active" : "Suspended"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Preferred Language</dt>
                    <dd className="mt-0.5 uppercase font-semibold text-slate-900">
                      {detailData.citizen.profile?.preferredLanguage || "en"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Ward / City</dt>
                    <dd className="mt-0.5 text-slate-800">
                      {[detailData.citizen.profile?.ward, detailData.citizen.profile?.city]
                        .filter(Boolean)
                        .join(" · ") || "Not specified"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Phone</dt>
                    <dd className="mt-0.5 text-slate-800">
                      {detailData.citizen.phone || "Not provided"}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-slate-500">Registered Address</dt>
                    <dd className="mt-0.5 text-slate-800">
                      {detailData.citizen.profile?.address || "Not provided"}
                    </dd>
                  </div>
                </dl>

                <div>
                  <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-600">
                    Complaint History ({detailData.complaints.length})
                  </h4>
                  {detailData.complaints.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-slate-500">
                      This citizen has not filed any complaints yet.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {detailData.complaints.map((cmp) => (
                        <li
                          key={cmp._id}
                          className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold text-civic-700">
                                {cmp.trackingId}
                              </span>
                              <StatusBadge status={cmp.status} />
                              <PriorityBadge priority={cmp.priority} />
                            </div>
                            <p className="mt-1 font-semibold text-slate-900">{cmp.title}</p>
                            <p className="text-[11px] text-slate-500">
                              {new Date(cmp.createdAt).toLocaleString()}
                            </p>
                          </div>
                          <Link
                            href={`/admin/complaints/${cmp._id}`}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Inspect
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Suspension / Activation */}
      {statusModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            statusModal.targetActive
              ? "Confirm Citizen Account Activation"
              : "Confirm Citizen Account Deactivation"
          }
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <form
            onSubmit={handleConfirmStatusUpdate}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">
              {statusModal.targetActive
                ? `Activate ${statusModal.citizen.name}?`
                : `Deactivate ${statusModal.citizen.name}?`}
            </h3>
            <p className="mt-1.5 text-xs text-slate-600">
              {statusModal.targetActive
                ? "The citizen will regain login access to submit and track complaints."
                : "The citizen will be signed out and blocked from logging in, while all existing complaints and audit history remain preserved."}
            </p>

            {statusError && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
                {statusError}
              </div>
            )}

            <div className="mt-4">
              <label htmlFor="citizen-status-reason" className="block text-xs font-semibold text-slate-700">
                Audit Reason (optional, min 3 chars if entered)
              </label>
              <textarea
                id="citizen-status-reason"
                rows={3}
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder="Document administrative justification..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setStatusModal(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={statusSubmitting}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
                  statusModal.targetActive
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                {statusSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {statusModal.targetActive ? "Confirm Activation" : "Confirm Deactivation"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function AdminCitizensPage() {
  return (
    <AdminShell>
      <AdminCitizensContent />
    </AdminShell>
  );
}
