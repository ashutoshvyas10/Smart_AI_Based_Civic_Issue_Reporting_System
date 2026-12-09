"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, ImagePlus, Loader2, ShieldAlert, Trash2, UploadCloud } from "lucide-react";
import { apiClient, extractApiErrorMessage, resolveImageUrl } from "@/lib/api";
import { Complaint, CompletionProof } from "@/types/api";

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const MAX_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_FILES = 4;

interface PreviewFile {
  file: File;
  previewUrl: string;
}

interface CompletionProofUploaderProps {
  complaintId: string;
  complaintStatus: Complaint["status"];
  onSubmitted: (updatedComplaint: Complaint, proof: CompletionProof) => void;
}

export function CompletionProofUploader({
  complaintId,
  complaintStatus,
  onSubmitted,
}: CompletionProofUploaderProps) {
  const [description, setDescription] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<PreviewFile[]>([]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      selectedFiles.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    };
  }, [selectedFiles]);

  const canUpload = complaintStatus === "In Progress";

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setSuccessMsg(null);
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    if (selectedFiles.length + files.length > MAX_FILES) {
      setError(`You can upload at most ${MAX_FILES} completion proof images.`);
      return;
    }

    const validAdditions: PreviewFile[] = [];
    for (const file of files) {
      if (!ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
        setError(`Unsupported file type '${file.name}'. Allowed formats: JPEG, PNG, WebP.`);
        return;
      }
      if (file.size > MAX_SIZE_BYTES) {
        setError(`File '${file.name}' exceeds the 5 MB limit.`);
        return;
      }
      validAdditions.push({ file, previewUrl: URL.createObjectURL(file) });
    }

    setSelectedFiles((prev) => [...prev, ...validAdditions]);
    e.target.value = "";
  };

  const removeFile = (index: number) => {
    setSelectedFiles((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, idx) => idx !== index);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!canUpload) {
      setError("Complaint must be in 'In Progress' status before submitting completion evidence.");
      return;
    }
    if (description.trim().length < 10) {
      setError("Completion description must be at least 10 characters.");
      return;
    }
    if (selectedFiles.length === 0) {
      setError("At least one completion proof image (JPEG, PNG, or WebP) is mandatory.");
      return;
    }

    const formData = new FormData();
    formData.append("description", description.trim());
    selectedFiles.forEach(({ file }) => formData.append("images", file));

    setSubmitting(true);
    setUploadProgress(0);
    try {
      const res = await apiClient.post<{
        data: { complaint: Complaint; completionProof: CompletionProof };
      }>(`/department/complaints/${complaintId}/completion-proof`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress(evt) {
          if (evt.total) {
            setUploadProgress(Math.round((evt.loaded * 100) / evt.total));
          }
        },
      });

      selectedFiles.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      setSelectedFiles([]);
      setDescription("");
      setSuccessMsg(
        "Completion evidence uploaded. Status moved to 'Resolved - Awaiting Verification'."
      );
      onSubmitted(res.data.data.complaint, res.data.data.completionProof);
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to upload completion proof."));
    } finally {
      setSubmitting(false);
      setUploadProgress(null);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <UploadCloud className="h-5 w-5 text-civic-600" />
          <h3 className="text-sm font-bold text-slate-900">
            Submit Mandatory Completion Evidence
          </h3>
        </div>
        <span className="text-xs font-medium text-slate-500">
          Moves ticket to Resolved - Awaiting Verification
        </span>
      </div>

      {!canUpload && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-700">
          {complaintStatus === "Resolved - Awaiting Verification"
            ? "Completion proof has been submitted and is awaiting administrator verification."
            : complaintStatus === "Completed"
            ? "This complaint has already been verified and marked Completed."
            : "Move this complaint to 'In Progress' before uploading completion photographs and remarks."}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {canUpload && (
        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4" noValidate>
          <div>
            <label
              htmlFor="completion-description"
              className="block text-xs font-semibold text-slate-700"
            >
              Work Completion Description *
            </label>
            <textarea
              id="completion-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the repair/cleanup work carried out, materials used, and site condition..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-civic-500 focus:outline-none focus:ring-2 focus:ring-civic-500/20"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-slate-700">
              Completion Proof Photographs * (1 to 4 images, JPEG/PNG/WebP, max 5 MB each)
            </span>

            <label className="mt-1.5 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center transition hover:border-civic-500 hover:bg-civic-50/40">
              <ImagePlus className="h-7 w-7 text-civic-600" />
              <span className="mt-1.5 text-xs font-semibold text-slate-800">
                Select after-work proof image(s)
              </span>
              <input
                aria-label="Completion proof images"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={handleFileSelect}
                className="sr-only"
              />
            </label>

            {selectedFiles.length > 0 && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {selectedFiles.map((item, idx) => (
                  <div
                    key={`${item.file.name}-${idx}`}
                    className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.previewUrl}
                      alt={`Proof preview ${idx + 1}`}
                      className="h-16 w-20 rounded object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-800">
                        {item.file.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {(item.file.size / 1024).toFixed(1)} KB
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${item.file.name}`}
                      onClick={() => removeFile(idx)}
                      className="rounded p-1.5 text-rose-600 hover:bg-rose-100"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {uploadProgress !== null && (
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-slate-600">
                <span>Uploading completion evidence...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full bg-civic-600 transition-all"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-civic-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-civic-700 disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Submitting Proof...
                </>
              ) : (
                <>
                  <UploadCloud className="h-4 w-4" /> Submit Completion Evidence
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function CompletionProofList({ proofs }: { proofs: CompletionProof[] }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="text-sm font-bold text-slate-900">
        Submitted Completion Evidence & Verification Status ({proofs.length})
      </h3>

      {proofs.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">
          No completion proof has been submitted for this complaint yet.
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          {proofs.map((proof) => {
            const label =
              proof.verificationStatus === "Pending"
                ? "Pending Verification"
                : proof.verificationStatus;
            return (
              <div
                key={proof._id}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4"
              >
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
                    {label}
                  </span>
                  <time className="text-xs text-slate-500">
                    Submitted {new Date(proof.submittedAt).toLocaleString()}
                  </time>
                </div>

                <p className="mt-2 text-sm text-slate-800">{proof.description}</p>

                {proof.verificationStatus === "Rejected" && proof.rejectionReason && (
                  <div className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
                    <strong>Admin Rejection Reason:</strong> {proof.rejectionReason}
                  </div>
                )}

                <div className="mt-3 flex flex-wrap gap-3">
                  {proof.images.map((img) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={img.publicId}
                      src={resolveImageUrl(img.secureUrl)}
                      alt="Submitted completion proof"
                      className="h-28 w-40 rounded-lg border border-slate-200 object-cover"
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
