"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AlertCircle, ArrowLeft, ClipboardCheck, Loader2, Map as MapIcon } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { AiPredictionCard } from "@/components/AiPredictionCard";
import { CompletionProofList } from "@/components/CompletionProofUploader";
import { OpenStreetMapPicker } from "@/components/OpenStreetMapPicker";
import { PriorityBadge } from "@/components/PriorityBadge";
import { StatusBadge } from "@/components/StatusBadge";
import { TimelineView } from "@/components/TimelineView";
import { apiClient, extractApiErrorMessage, resolveImageUrl } from "@/lib/api";
import { Complaint, CompletionProof, StatusHistoryEntry } from "@/types/api";

function AdminComplaintInspectionContent() {
  const params = useParams<{ id: string }>();
  const complaintId = params?.id;

  const [complaint, setComplaint] = useState<Complaint | null>(null);
  const [history, setHistory] = useState<StatusHistoryEntry[]>([]);
  const [proofs, setProofs] = useState<CompletionProof[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
      setError(extractApiErrorMessage(err, "Unable to load complaint inspection details."));
    } finally {
      setLoading(false);
    }
  }, [complaintId]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-20 text-sm text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-civic-600" />
        Loading complaint inspection view...
      </div>
    );
  }

  if (error || !complaint) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
        <p className="flex items-center gap-2 font-semibold">
          <AlertCircle className="h-4 w-4" />
          {error || "Complaint not found."}
        </p>
        <Link href="/admin" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold underline">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Admin Console
        </Link>
      </div>
    );
  }

  const lat = complaint.location?.coordinates?.[1] ?? 0;
  const lng = complaint.location?.coordinates?.[0] ?? 0;
  const citizen =
    typeof complaint.citizenId === "object" && complaint.citizenId
      ? complaint.citizenId
      : null;
  const department =
    typeof complaint.departmentId === "object" && complaint.departmentId
      ? complaint.departmentId
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin"
              className="inline-flex items-center gap-1 text-xs font-semibold text-civic-700 hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Admin Queue
            </Link>
            <span className="text-slate-300">|</span>
            <Link
              href="/admin/map"
              className="inline-flex items-center gap-1 text-xs font-semibold text-civic-700 hover:underline"
            >
              <MapIcon className="h-3.5 w-3.5" />
              City Map
            </Link>
          </div>
          <p className="mt-2 font-mono text-xs font-bold text-civic-700">{complaint.trackingId}</p>
          <h1 className="text-xl font-bold text-slate-900">{complaint.title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={complaint.status} />
          <PriorityBadge priority={complaint.priority} />
          {complaint.status === "Resolved - Awaiting Verification" && (
            <Link
              href="/admin/verification"
              className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-700"
            >
              <ClipboardCheck className="h-4 w-4" />
              Review Completion Proof
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Citizen Report & Description</h2>
            <p className="mt-2 text-sm text-slate-700">{complaint.description}</p>
            <dl className="mt-4 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-slate-500">Citizen Submitter</dt>
                <dd className="font-semibold text-slate-900">
                  {citizen ? `${citizen.name} (${citizen.email})` : "Registered Citizen"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Assigned Department</dt>
                <dd className="font-semibold text-slate-900">
                  {department ? `${department.name} (${department.code})` : "Unassigned"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Category</dt>
                <dd className="font-semibold text-slate-900">
                  {complaint.category || "Pending Triage"}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Submitted Timestamp</dt>
                <dd className="text-slate-800">{new Date(complaint.createdAt).toLocaleString()}</dd>
              </div>
            </dl>

            {complaint.images && complaint.images.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-xs font-semibold text-slate-700">Citizen Evidence Photos</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {complaint.images.map((img) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={img.publicId}
                      src={resolveImageUrl(img.secureUrl)}
                      alt={complaint.title}
                      className="h-48 w-full rounded-xl border border-slate-200 object-cover"
                    />
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">Issue Location (OpenStreetMap)</h2>
            <OpenStreetMapPicker
              latitude={lat}
              longitude={lng}
              address={complaint.location?.address || ""}
              interactive={false}
            />
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">Completion Proofs</h2>
            <CompletionProofList proofs={proofs} />
          </section>
        </div>

        <div className="space-y-6">
          <AiPredictionCard ai={complaint.aiPrediction} />
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">Status Audit Timeline</h2>
            <TimelineView entries={history} />
          </section>
        </div>
      </div>
    </div>
  );
}

export default function AdminComplaintInspectionPage() {
  return (
    <AdminShell>
      <AdminComplaintInspectionContent />
    </AdminShell>
  );
}
