"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2, PlayCircle, UserCheck } from "lucide-react";
import { AiPredictionCard } from "@/components/AiPredictionCard";
import {
  CompletionProofList,
  CompletionProofUploader,
} from "@/components/CompletionProofUploader";
import { OpenStreetMapPicker } from "@/components/OpenStreetMapPicker";
import { PriorityBadge } from "@/components/PriorityBadge";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { StatusBadge } from "@/components/StatusBadge";
import { TimelineView } from "@/components/TimelineView";
import { apiClient, extractApiErrorMessage, resolveImageUrl } from "@/lib/api";
import { useAuth } from "@/lib/authContext";
import { Complaint, CompletionProof, StatusHistoryEntry } from "@/types/api";

function DepartmentComplaintDetailContent() {
  const { user } = useAuth();
  const params = useParams<{ id: string }>();
  const complaintId = params?.id;

  const [complaint, setComplaint] = useState<Complaint | null>(null);
  const [history, setHistory] = useState<StatusHistoryEntry[]>([]);
  const [proofs, setProofs] = useState<CompletionProof[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  const [pendingStatusTarget, setPendingStatusTarget] = useState<"Acknowledged" | "In Progress" | null>(
    null
  );
  const [statusRemarks, setStatusRemarks] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const loadDetails = useCallback(async () => {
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
      setError(extractApiErrorMessage(err, "Unable to load department complaint details."));
    } finally {
      setLoading(false);
    }
  }, [complaintId]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  const confirmStatusUpdate = async () => {
    if (!pendingStatusTarget || !complaintId) return;
    setUpdatingStatus(true);
    setError(null);
    setActionBanner(null);

    try {
      await apiClient.patch(`/department/complaints/${complaintId}/status`, {
        status: pendingStatusTarget,
        ...(statusRemarks.trim().length >= 3 ? { remarks: statusRemarks.trim() } : {}),
      });
      setActionBanner(`Complaint status updated to '${pendingStatusTarget}'.`);
      setPendingStatusTarget(null);
      setStatusRemarks("");
      await loadDetails();
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to update complaint status."));
    } finally {
      setUpdatingStatus(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading assigned complaint...
      </div>
    );
  }

  if (error && !complaint) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{error}</span>
        </div>
        <Link
          href="/department"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-civic-600"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Department Queue
        </Link>
      </div>
    );
  }

  if (!complaint) return null;

  const citizenName =
    typeof complaint.citizenId === "object" && complaint.citizenId
      ? complaint.citizenId.name
      : "Citizen Reporter";
  const officerId =
    typeof complaint.assignedOfficerId === "object" && complaint.assignedOfficerId
      ? complaint.assignedOfficerId._id
      : complaint.assignedOfficerId;
  const isAssignedToMe = Boolean(officerId && officerId === user?.id);
  const [lng, lat] = complaint.location.coordinates;

  const canAcknowledge = complaint.status === "Assigned";
  const canStartWork =
    complaint.status === "Assigned" ||
    complaint.status === "Acknowledged" ||
    complaint.status === "Reopened";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/department"
            className="inline-flex items-center gap-1 text-xs font-semibold text-civic-600 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Department Dashboard
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="rounded bg-slate-200 px-2.5 py-0.5 font-mono text-xs font-bold text-slate-800">
              {complaint.trackingId}
            </span>
            <StatusBadge status={complaint.status} />
            <PriorityBadge priority={complaint.priority} />
            {isAssignedToMe && (
              <span className="rounded-full bg-civic-100 px-2.5 py-0.5 text-xs font-semibold text-civic-800">
                Assigned to You
              </span>
            )}
          </div>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{complaint.title}</h1>
        </div>

        {/* Status Transition Action Buttons */}
        <div className="flex flex-wrap gap-2">
          {canAcknowledge && (
            <button
              type="button"
              onClick={() => setPendingStatusTarget("Acknowledged")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700"
            >
              <UserCheck className="h-4 w-4" /> Acknowledge Complaint
            </button>
          )}
          {canStartWork && (
            <button
              type="button"
              onClick={() => setPendingStatusTarget("In Progress")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-cyan-700"
            >
              <PlayCircle className="h-4 w-4" /> Mark In Progress
            </button>
          )}
        </div>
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

      {actionBanner && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{actionBanner}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Issue Report Details</h2>
            <p className="mt-2 whitespace-pre-line text-sm text-slate-700">
              {complaint.description}
            </p>
            <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-3">
              <div>
                <span className="text-slate-500">Reported By</span>
                <p className="font-semibold text-slate-900">{citizenName}</p>
              </div>
              <div>
                <span className="text-slate-500">Category</span>
                <p className="font-semibold text-slate-900">
                  {complaint.category || "Unassigned"}
                </p>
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

          <CompletionProofUploader
            complaintId={complaint._id}
            complaintStatus={complaint.status}
            onSubmitted={() => {
              void loadDetails();
            }}
          />

          <CompletionProofList proofs={proofs} />

          <TimelineView entries={history} />
        </div>

        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">Original Citizen Photograph</h2>
            {complaint.images.length > 0 ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={resolveImageUrl(complaint.images[0].secureUrl)}
                alt={complaint.title}
                className="h-56 w-full rounded-xl border border-slate-200 object-cover"
              />
            ) : (
              <p className="text-xs text-slate-500">No photograph attached by citizen.</p>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">Issue Location</h2>
            <OpenStreetMapPicker
              latitude={lat}
              longitude={lng}
              address={complaint.location.address}
              interactive={false}
            />
          </div>
        </div>
      </div>

      {/* Confirmation Dialog for Status Updates */}
      {pendingStatusTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              Confirm Status Update: {pendingStatusTarget}
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              This will update complaint <strong>{complaint.trackingId}</strong> and notify the
              citizen.
            </p>
            <div className="mt-4">
              <label htmlFor="status-remarks" className="block text-xs font-semibold text-slate-700">
                Progress Remarks (Optional)
              </label>
              <textarea
                id="status-remarks"
                rows={3}
                value={statusRemarks}
                onChange={(e) => setStatusRemarks(e.target.value)}
                placeholder="e.g., Field inspection crew dispatched to site..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-civic-500 focus:outline-none"
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingStatusTarget(null);
                  setStatusRemarks("");
                }}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => void confirmStatusUpdate()}
                className="rounded-lg bg-civic-600 px-4 py-2 text-xs font-semibold text-white hover:bg-civic-700 disabled:opacity-60"
              >
                {updatingStatus ? "Updating..." : `Confirm ${pendingStatusTarget}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function DepartmentComplaintDetailPage() {
  return (
    <ProtectedRoute allowedRoles={["department_officer"]}>
      <DepartmentComplaintDetailContent />
    </ProtectedRoute>
  );
}
