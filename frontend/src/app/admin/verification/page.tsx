"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { PriorityBadge } from "@/components/PriorityBadge";
import { StatusBadge } from "@/components/StatusBadge";
import { apiClient, extractApiErrorMessage, resolveImageUrl } from "@/lib/api";
import { AdminCompletionProofItem, PaginationMeta } from "@/types/api";

type FilterStatus = "" | "Pending" | "Verified" | "Rejected";

function AdminVerificationContent() {
  const [proofs, setProofs] = useState<AdminCompletionProofItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [statusFilter, setStatusFilter] = useState<FilterStatus>("Pending");
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Image lightbox preview
  const [previewImage, setPreviewImage] = useState<{ url: string; caption: string } | null>(null);

  // Confirmation modal state
  const [decisionModal, setDecisionModal] = useState<{
    proof: AdminCompletionProofItem;
    decision: "approve" | "reject";
  } | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadProofs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), limit: "10" });
      if (statusFilter) params.set("verificationStatus", statusFilter);

      const res = await apiClient.get<{
        data: AdminCompletionProofItem[];
        meta?: { pagination?: PaginationMeta };
      }>(`/admin/completion-proofs?${params.toString()}`);

      setProofs(res.data.data || []);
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
    void loadProofs();
  }, [loadProofs]);

  const openDecisionModal = (proof: AdminCompletionProofItem, decision: "approve" | "reject") => {
    setDecisionModal({ proof, decision });
    setRejectionReason("");
    setDecisionError(null);
  };

  const handleConfirmDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decisionModal) return;

    if (decisionModal.decision === "reject" && rejectionReason.trim().length < 5) {
      setDecisionError("Rejection reason is mandatory and must be at least 5 characters.");
      return;
    }

    setSubmitting(true);
    setDecisionError(null);
    setSuccessBanner(null);

    try {
      const payload =
        decisionModal.decision === "approve"
          ? { decision: "approve" }
          : { decision: "reject", rejectionReason: rejectionReason.trim() };

      const res = await apiClient.patch<{ message?: string }>(
        `/admin/completion-proofs/${decisionModal.proof._id}/verify`,
        payload
      );

      setSuccessBanner(
        res.data.message ||
          (decisionModal.decision === "approve"
            ? "Completion proof approved and complaint marked Completed."
            : "Completion proof rejected and complaint returned to In Progress.")
      );
      setDecisionModal(null);
      await loadProofs();
    } catch (err) {
      setDecisionError(extractApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const statusTabs: Array<{ label: string; value: FilterStatus }> = [
    { label: "Pending Review", value: "Pending" },
    { label: "Verified", value: "Verified" },
    { label: "Rejected", value: "Rejected" },
    { label: "All Submissions", value: "" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Completion Proof Verification Console
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Audit field evidence submitted by departments before marking civic issues Completed.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadProofs()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>
      {/* Status Tabs */}
      <div className="flex flex-wrap gap-2">
        {statusTabs.map((tab) => {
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
            onClick={() => void loadProofs()}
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
          Loading completion proofs...
        </div>
      ) : proofs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-14 text-center">
          <ClipboardCheck className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-700">
            No completion proofs in this view
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Switch filter tabs above to inspect verified or rejected evidence history.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {proofs.map((proof) => {
            const officer =
              typeof proof.submittedBy === "object" && proof.submittedBy
                ? proof.submittedBy
                : null;
            const reviewer =
              typeof proof.reviewedBy === "object" && proof.reviewedBy
                ? proof.reviewedBy
                : null;
            const verificationBadge =
              proof.verificationStatus === "Verified"
                ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                : proof.verificationStatus === "Rejected"
                ? "bg-rose-100 text-rose-800 border-rose-300"
                : "bg-purple-100 text-purple-800 border-purple-300";

            return (
              <article
                key={proof._id}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-civic-700">
                        {proof.complaintId?.trackingId || "N/A"}
                      </span>
                      {proof.complaintId?.status && (
                        <StatusBadge status={proof.complaintId.status} />
                      )}
                      {proof.complaintId?.priority && (
                        <PriorityBadge priority={proof.complaintId.priority} />
                      )}
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${verificationBadge}`}
                      >
                        Proof: {proof.verificationStatus}
                      </span>
                    </div>
                    <h2 className="mt-1.5 text-base font-bold text-slate-900">
                      {proof.complaintId?.title || "Complaint Record"}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Department: <strong>{proof.departmentId?.name || "Assigned Wing"}</strong> ·
                      Officer: <strong>{officer?.name || "Department Officer"}</strong> (
                      {officer?.email || "—"}) · Submitted:{" "}
                      {new Date(proof.submittedAt).toLocaleString()}
                    </p>
                  </div>

                  {proof.verificationStatus === "Pending" && (
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        onClick={() => openDecisionModal(proof, "approve")}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Approve Proof
                      </button>
                      <button
                        type="button"
                        onClick={() => openDecisionModal(proof, "reject")}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-rose-700"
                      >
                        <XCircle className="h-4 w-4" />
                        Reject Proof
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-2">
                  {/* Original Complaint Summary */}
                  <div className="rounded-xl bg-slate-50 p-4 text-xs">
                    <p className="font-bold uppercase tracking-wide text-slate-500">
                      Original Complaint Context
                    </p>
                    <p className="mt-2 text-slate-700">
                      {proof.complaintId?.description || "No original description populated."}
                    </p>
                    {proof.complaintId?.location?.address && (
                      <p className="mt-2 text-[11px] text-slate-500">
                        Location: {proof.complaintId.location.address}
                      </p>
                    )}
                    {proof.complaintId?.images && proof.complaintId.images.length > 0 && (
                      <div className="mt-3">
                        <p className="mb-1.5 font-semibold text-slate-700">Before (Citizen Photo)</p>
                        <div className="flex flex-wrap gap-2">
                          {proof.complaintId.images.map((img) => (
                            <button
                              key={img.publicId}
                              type="button"
                              onClick={() =>
                                setPreviewImage({
                                  url: resolveImageUrl(img.secureUrl),
                                  caption: `${proof.complaintId.trackingId} — Original Issue Image`,
                                })
                              }
                              className="group relative overflow-hidden rounded-lg border border-slate-200"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={resolveImageUrl(img.secureUrl)}
                                alt="Original citizen complaint"
                                className="h-24 w-32 object-cover transition-transform group-hover:scale-105"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Submitted Department Completion Evidence */}
                  <div className="rounded-xl border border-slate-200 p-4 text-xs">
                    <p className="font-bold uppercase tracking-wide text-civic-700">
                      Department Completion Evidence
                    </p>
                    <p className="mt-2 text-slate-800">{proof.description}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {proof.images.map((img) => (
                        <button
                          key={img.publicId}
                          type="button"
                          onClick={() =>
                            setPreviewImage({
                              url: resolveImageUrl(img.secureUrl),
                              caption: `${proof.complaintId?.trackingId || ""} — Completion Proof`,
                            })
                          }
                          className="group relative overflow-hidden rounded-lg border border-slate-200"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={resolveImageUrl(img.secureUrl)}
                            alt={img.originalName || "Completion evidence"}
                            className="h-28 w-40 object-cover transition-transform group-hover:scale-105"
                          />
                          <span className="absolute bottom-1 right-1 inline-flex items-center gap-1 rounded bg-slate-900/75 px-1.5 py-0.5 text-[10px] font-medium text-white">
                            <Eye className="h-3 w-3" /> Preview
                          </span>
                        </button>
                      ))}
                    </div>

                    {proof.verificationStatus !== "Pending" && (
                      <div className="mt-3 rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600">
                        <p>
                          <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-slate-500" />
                          Reviewed by <strong>{reviewer?.name || "Admin"}</strong>
                          {proof.reviewedAt
                            ? ` on ${new Date(proof.reviewedAt).toLocaleString()}`
                            : ""}
                        </p>
                        {proof.rejectionReason && (
                          <p className="mt-1 text-rose-700">
                            <strong>Rejection Reason:</strong> {proof.rejectionReason}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
        <span>
          Page {pagination.page} of {pagination.totalPages} ({pagination.total} proofs)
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

      {/* Image Preview Modal */}
      {previewImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Evidence Image Preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-4"
        >
          <div className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-2xl bg-white p-4 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-800">{previewImage.caption}</p>
              <button
                type="button"
                aria-label="Close Preview"
                onClick={() => setPreviewImage(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewImage.url}
              alt={previewImage.caption}
              className="max-h-[75vh] w-full rounded-xl object-contain"
            />
          </div>
        </div>
      )}

      {/* Confirmation Decision Modal */}
      {decisionModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={
            decisionModal.decision === "approve"
              ? "Confirm Proof Approval"
              : "Confirm Proof Rejection"
          }
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <form
            onSubmit={handleConfirmDecision}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">
              {decisionModal.decision === "approve"
                ? "Approve Completion Proof?"
                : "Reject Completion Proof?"}
            </h3>
            <p className="mt-1.5 text-xs text-slate-600">
              Complaint{" "}
              <strong className="font-mono">{decisionModal.proof.complaintId?.trackingId}</strong>{" "}
              will transition to{" "}
              <strong>
                {decisionModal.decision === "approve" ? "Completed" : "In Progress"}
              </strong>
              .
            </p>

            {decisionError && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
                {decisionError}
              </div>
            )}

            {decisionModal.decision === "reject" && (
              <div className="mt-4">
                <label
                  htmlFor="rejection-reason"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Mandatory Rejection Reason (min 5 characters) *
                </label>
                <textarea
                  id="rejection-reason"
                  rows={3}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Describe why the completion photo or remarks do not verify resolution..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  required
                />
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setDecisionModal(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 ${
                  decisionModal.decision === "approve"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : "bg-rose-600 hover:bg-rose-700"
                }`}
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {decisionModal.decision === "approve" ? "Confirm Approval" : "Confirm Rejection"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function AdminVerificationConsolePage() {
  return (
    <AdminShell>
      <AdminVerificationContent />
    </AdminShell>
  );
}
