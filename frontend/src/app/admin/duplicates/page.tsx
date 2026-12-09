"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  CopyCheck,
  GitMerge,
  Loader2,
  MapPin,
  RefreshCw,
  Unlink,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { PriorityBadge } from "@/components/PriorityBadge";
import { StatusBadge } from "@/components/StatusBadge";
import { apiClient, extractApiErrorMessage, resolveImageUrl } from "@/lib/api";
import { DuplicateComplaintGroup, PaginationMeta } from "@/types/api";

type DupStatusFilter = "" | "Flagged" | "Linked" | "Confirmed" | "Dismissed";

function AdminDuplicatesContent() {
  const [groups, setGroups] = useState<DuplicateComplaintGroup[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [statusFilter, setStatusFilter] = useState<DupStatusFilter>("");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const [reviewModal, setReviewModal] = useState<{
    group: DuplicateComplaintGroup;
    decision: "confirm" | "dismiss";
  } | null>(null);
  const [notes, setNotes] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadDuplicates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), limit: "10" });
      if (statusFilter) params.set("status", statusFilter);

      const res = await apiClient.get<{
        data: DuplicateComplaintGroup[];
        meta?: { pagination?: PaginationMeta };
      }>(`/admin/duplicates?${params.toString()}`);

      setGroups(res.data.data || []);
      if (res.data.meta?.pagination) {
        setPagination(res.data.meta.pagination);
      }
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    void loadDuplicates();
  }, [loadDuplicates]);

  const openReviewModal = (group: DuplicateComplaintGroup, decision: "confirm" | "dismiss") => {
    setReviewModal({ group, decision });
    setNotes(group.notes || "");
    setReviewError(null);
  };

  const handleConfirmReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModal) return;

    setSubmitting(true);
    setReviewError(null);
    setSuccessBanner(null);

    try {
      const res = await apiClient.patch<{ message?: string }>(
        `/admin/duplicates/${reviewModal.group._id}/review`,
        {
          decision: reviewModal.decision,
          notes: notes.trim() || undefined,
        }
      );
      setSuccessBanner(
        res.data.message ||
          (reviewModal.decision === "confirm"
            ? "Duplicate group confirmed and linked."
            : "Duplicate group dismissed and unlinked.")
      );
      setReviewModal(null);
      await loadDuplicates();
    } catch (err) {
      setReviewError(extractApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const tabs: Array<{ label: string; value: DupStatusFilter }> = [
    { label: "All Groups", value: "" },
    { label: "Flagged", value: "Flagged" },
    { label: "Linked", value: "Linked" },
    { label: "Confirmed", value: "Confirmed" },
    { label: "Dismissed", value: "Dismissed" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Duplicate Complaint Management
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Compare spatial, textual, and image pHash signals before linking or dismissing similar citizen reports.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadDuplicates()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => {
          const active = statusFilter === tab.value;
          return (
            <button
              key={tab.label}
              type="button"
              onClick={() => {
                setPage(1);
                setStatusFilter(tab.value);
              }}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                active
                  ? "bg-civic-700 text-white shadow-sm"
                  : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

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
            onClick={() => void loadDuplicates()}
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
          Loading duplicate complaint groups...
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center">
          <CopyCheck className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-700">
            No duplicate complaint groups in this status
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Potential duplicates flagged by geospatial proximity, text, or image pHash appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => {
            const members = (group.memberComplaintIds || []).filter(
              (m) => m && m._id !== group.primaryComplaintId?._id
            );
            const badgeStyle =
              group.status === "Confirmed"
                ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                : group.status === "Dismissed"
                ? "bg-slate-100 text-slate-700 border-slate-300"
                : group.status === "Linked"
                ? "bg-blue-100 text-blue-800 border-blue-300"
                : "bg-amber-100 text-amber-800 border-amber-300";

            return (
              <article
                key={group._id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeStyle}`}
                    >
                      Group Status: {group.status}
                    </span>
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                      Combined Score: {Math.round((group.signals?.combinedScore || 0) * 100)}%
                    </span>
                    <span className="text-xs text-slate-500">
                      Text {Math.round((group.signals?.textSimilarity || 0) * 100)}% · Distance{" "}
                      {Math.round(group.signals?.geoDistanceMeters || 0)}m · ΔTime{" "}
                      {Number(group.signals?.timeDiffHours || 0).toFixed(1)}h
                      {group.signals?.imagePhashDistance !== null &&
                      group.signals?.imagePhashDistance !== undefined
                        ? ` · Image pHash dist ${group.signals.imagePhashDistance}`
                        : ""}
                    </span>
                  </div>

                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => openReviewModal(group, "confirm")}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-civic-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-civic-800"
                    >
                      <GitMerge className="h-3.5 w-3.5" />
                      Confirm & Link
                    </button>
                    <button
                      type="button"
                      onClick={() => openReviewModal(group, "dismiss")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Unlink className="h-3.5 w-3.5" />
                      Dismiss / Unlink
                    </button>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
                  {/* Primary Complaint */}
                  {group.primaryComplaintId && (
                    <div className="rounded-xl border border-civic-200 bg-civic-50/30 p-4 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-bold uppercase tracking-wide text-civic-700">
                          Primary Report
                        </span>
                        <span className="font-mono font-bold text-civic-800">
                          {group.primaryComplaintId.trackingId}
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-sm font-bold text-slate-900">
                        {group.primaryComplaintId.title}
                      </h3>
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        <StatusBadge status={group.primaryComplaintId.status} />
                        <PriorityBadge priority={group.primaryComplaintId.priority} />
                        {group.primaryComplaintId.category && (
                          <span className="rounded bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200">
                            {group.primaryComplaintId.category}
                          </span>
                        )}
                      </div>
                      <p className="mt-2 text-slate-700">{group.primaryComplaintId.description}</p>
                      <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-500">
                        <MapPin className="h-3 w-3" />
                        {group.primaryComplaintId.location?.address || "No address"} ·{" "}
                        {new Date(group.primaryComplaintId.createdAt).toLocaleString()}
                      </p>
                      {group.primaryComplaintId.images?.[0] && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={resolveImageUrl(group.primaryComplaintId.images[0].secureUrl)}
                          alt={group.primaryComplaintId.trackingId}
                          className="mt-3 h-28 w-44 rounded-lg border border-slate-200 object-cover"
                        />
                      )}
                    </div>
                  )}

                  {/* Candidate / Member Reports */}
                  <div className="space-y-3">
                    {(members.length > 0 ? members : group.memberComplaintIds || []).map((m) => (
                      <div
                        key={m._id}
                        className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold uppercase tracking-wide text-slate-600">
                            Related Report {m.isDuplicateLinked ? "(Linked)" : "(Unlinked)"}
                          </span>
                          <span className="font-mono font-bold text-slate-800">{m.trackingId}</span>
                        </div>
                        <h3 className="mt-1.5 text-sm font-bold text-slate-900">{m.title}</h3>
                        <div className="mt-1.5 flex flex-wrap gap-2">
                          <StatusBadge status={m.status} />
                          <PriorityBadge priority={m.priority} />
                          {m.category && (
                            <span className="rounded bg-white px-2 py-0.5 font-medium text-slate-700 ring-1 ring-slate-200">
                              {m.category}
                            </span>
                          )}
                        </div>
                        <p className="mt-2 text-slate-700">{m.description}</p>
                        <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-500">
                          <MapPin className="h-3 w-3" />
                          {m.location?.address || "No address"} ·{" "}
                          {new Date(m.createdAt).toLocaleString()}
                        </p>
                        {m.images?.[0] && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={resolveImageUrl(m.images[0].secureUrl)}
                            alt={m.trackingId}
                            className="mt-3 h-28 w-44 rounded-lg border border-slate-200 object-cover"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {group.notes && (
                  <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                    <CheckCircle2 className="mr-1 inline h-3.5 w-3.5 text-slate-500" />
                    <strong>Admin Notes:</strong> {group.notes}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
        <span>
          Page {pagination.page} of {pagination.totalPages} ({pagination.total} groups)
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

      {/* Review Modal */}
      {reviewModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            reviewModal.decision === "confirm"
              ? "Confirm Duplicate Group"
              : "Dismiss Duplicate Group"
          }
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <form
            onSubmit={handleConfirmReview}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">
              {reviewModal.decision === "confirm"
                ? "Confirm & Link Duplicate Complaints?"
                : "Dismiss Duplicate Relationship?"}
            </h3>
            <p className="mt-1.5 text-xs text-slate-600">
              {reviewModal.decision === "confirm"
                ? "Member reports will be linked to the primary report while preserving every citizen submission and history."
                : "Member reports will be unlinked and marked distinct while preserving all citizen records."}
            </p>

            {reviewError && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
                {reviewError}
              </div>
            )}

            <div className="mt-4">
              <label htmlFor="dup-notes" className="block text-xs font-semibold text-slate-700">
                Reviewer Notes (optional)
              </label>
              <textarea
                id="dup-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Document reasoning for linking or keeping separate..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setReviewModal(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-civic-700 px-4 py-2 text-xs font-semibold text-white hover:bg-civic-800 disabled:opacity-50"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {reviewModal.decision === "confirm" ? "Confirm & Link" : "Dismiss & Unlink"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function AdminDuplicatesPage() {
  return (
    <AdminShell>
      <AdminDuplicatesContent />
    </AdminShell>
  );
}
