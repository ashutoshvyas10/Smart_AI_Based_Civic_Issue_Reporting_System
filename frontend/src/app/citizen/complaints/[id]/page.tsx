"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, RotateCcw, ShieldAlert } from "lucide-react";
import { AiPredictionCard } from "@/components/AiPredictionCard";
import { OpenStreetMapPicker } from "@/components/OpenStreetMapPicker";
import { PriorityBadge } from "@/components/PriorityBadge";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { StatusBadge } from "@/components/StatusBadge";
import { TimelineView } from "@/components/TimelineView";
import { apiClient, extractApiErrorMessage, resolveImageUrl } from "@/lib/api";
import { Complaint, CompletionProof, StatusHistoryEntry } from "@/types/api";

function ComplaintDetailContent() {
  const params = useParams<{ id: string }>();
  const complaintId = params?.id;

  const [complaint, setComplaint] = useState<Complaint | null>(null);
  const [history, setHistory] = useState<StatusHistoryEntry[]>([]);
  const [proofs, setProofs] = useState<CompletionProof[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [reopenModalOpen, setReopenModalOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [reopenError, setReopenError] = useState<string | null>(null);
  const [reopening, setReopening] = useState(false);

  const loadComplaint = useCallback(async () => {
    if (!complaintId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get<{
        data: {
          complaint: Complaint;
          statusHistory: StatusHistoryEntry[];
          completionProofs: CompletionProof[];
        };
      }>(`/complaints/${complaintId}`);
      setComplaint(res.data.data.complaint);
      setHistory(res.data.data.statusHistory || []);
      setProofs(res.data.data.completionProofs || []);
    } catch (err) {
      setError(extractApiErrorMessage(err, "Unable to load complaint details."));
    } finally {
      setLoading(false);
    }
  }, [complaintId]);

  useEffect(() => {
    void loadComplaint();
  }, [loadComplaint]);

  const handleReopenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReopenError(null);
    if (reopenReason.trim().length < 10) {
      setReopenError("Please describe why the issue is unresolved (at least 10 characters).");
      return;
    }

    setReopening(true);
    try {
      await apiClient.post(`/complaints/${complaintId}/reopen`, {
        reason: reopenReason.trim(),
      });
      setReopenModalOpen(false);
      setReopenReason("");
      await loadComplaint();
    } catch (err) {
      setReopenError(extractApiErrorMessage(err, "Failed to reopen complaint."));
    } finally {
      setReopening(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading complaint tracking details...
      </div>
    );
  }

  if (error || !complaint) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{error || "Complaint not found."}</span>
        </div>
        <Link href="/citizen" className="inline-flex items-center gap-1.5 text-sm font-semibold text-civic-600">
          <ArrowLeft className="h-4 w-4" /> Back to Dashboard
        </Link>
      </div>
    );
  }

  const deptName =
    typeof complaint.departmentId === "object" && complaint.departmentId
      ? complaint.departmentId.name
      : "Pending Administrative Assignment";
  const canReopen =
    complaint.status === "Completed" ||
    complaint.status === "Resolved - Awaiting Verification";
  const [lng, lat] = complaint.location.coordinates;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            href="/citizen"
            className="inline-flex items-center gap-1 text-xs font-semibold text-civic-600 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Citizen Dashboard
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <span className="rounded bg-slate-200 px-2.5 py-0.5 font-mono text-xs font-bold text-slate-800">
              {complaint.trackingId}
            </span>
            <StatusBadge status={complaint.status} />
            <PriorityBadge priority={complaint.priority} />
          </div>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{complaint.title}</h1>
        </div>

        {canReopen && (
          <button
            type="button"
            onClick={() => setReopenModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-orange-300 bg-orange-50 px-4 py-2 text-sm font-semibold text-orange-800 hover:bg-orange-100"
          >
            <RotateCcw className="h-4 w-4" />
            Request Reopening
          </button>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Citizen Complaint Description</h2>
            <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{complaint.description}</p>
            <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-3">
              <div>
                <span className="text-slate-500">Assigned Category</span>
                <p className="font-semibold text-slate-900">
                  {complaint.category || "Manual Review"}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Assigned Department</span>
                <p className="font-semibold text-slate-900">{deptName}</p>
              </div>
              <div>
                <span className="text-slate-500">Submitted On</span>
                <p className="font-semibold text-slate-900">
                  {new Date(complaint.createdAt).toLocaleString()}
                </p>
              </div>
            </div>
          </div>

          <AiPredictionCard ai={complaint.aiPrediction} />

          {/* Completion Evidence Section */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">
              Department Completion Proof & Verification ({proofs.length})
            </h2>
            {proofs.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">
                No completion evidence uploaded by the assigned department yet.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {proofs.map((proof) => (
                  <div key={proof._id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          proof.verificationStatus === "Verified"
                            ? "bg-emerald-100 text-emerald-800"
                            : proof.verificationStatus === "Rejected"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {proof.verificationStatus === "Verified" ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5" />
                        )}
                        Verification: {proof.verificationStatus}
                      </span>
                      <time className="text-xs text-slate-500">
                        Submitted {new Date(proof.submittedAt).toLocaleString()}
                      </time>
                    </div>
                    <p className="mt-2 text-sm text-slate-800">{proof.description}</p>
                    {proof.rejectionReason && (
                      <p className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                        <strong>Rejection Reason:</strong> {proof.rejectionReason}
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap gap-3">
                      {proof.images.map((img) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={img.publicId}
                          src={resolveImageUrl(img.secureUrl)}
                          alt="Department completion proof"
                          className="h-32 w-44 rounded-lg border border-slate-200 object-cover"
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <TimelineView entries={history} />
        </div>

        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">Original Reported Photo</h2>
            {complaint.images.length > 0 ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={resolveImageUrl(complaint.images[0].secureUrl)}
                alt={complaint.title}
                className="h-56 w-full rounded-xl border border-slate-200 object-cover"
              />
            ) : (
              <p className="text-xs text-slate-500">No photograph attached to this report.</p>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">Pinned Issue Location</h2>
            <OpenStreetMapPicker
              latitude={lat}
              longitude={lng}
              address={complaint.location.address}
              interactive={false}
            />
          </div>
        </div>
      </div>

      {reopenModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">Request Complaint Reopening</h3>
            <p className="mt-1 text-xs text-slate-600">
              Explain why the resolution is incomplete or unsatisfactory. This will notify the
              assigned department and administrators.
            </p>
            {reopenError && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {reopenError}
              </div>
            )}
            <form onSubmit={(e) => void handleReopenSubmit(e)} className="mt-4 space-y-4">
              <textarea
                rows={4}
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="Describe what remains unresolved (min 10 characters)..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-civic-500 focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReopenModalOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reopening}
                  className="rounded-lg bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-60"
                >
                  {reopening ? "Submitting..." : "Confirm Reopen"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ComplaintDetailPage() {
  return (
    <ProtectedRoute allowedRoles={["citizen"]}>
      <ComplaintDetailContent />
    </ProtectedRoute>
  );
}
