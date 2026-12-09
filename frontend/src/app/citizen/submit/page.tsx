"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, ImagePlus, Send, Trash2 } from "lucide-react";
import { AiPredictionCard } from "@/components/AiPredictionCard";
import { OpenStreetMapPicker } from "@/components/OpenStreetMapPicker";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { StatusBadge } from "@/components/StatusBadge";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { Complaint, DuplicateCandidate } from "@/types/api";

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const MAX_SIZE_BYTES = 5 * 1024 * 1024;

function SubmitComplaintContent() {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [latitude, setLatitude] = useState(18.5204);
  const [longitude, setLongitude] = useState(73.8567);
  const [address, setAddress] = useState("");
  const [landmark, setLandmark] = useState("");
  const [locationConfirmed, setLocationConfirmed] = useState(false);

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [submittedResult, setSubmittedResult] = useState<{
    complaint: Complaint;
    duplicateCandidates: DuplicateCandidate[];
  } | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
      setError("Please select a valid JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > MAX_SIZE_BYTES) {
      setError("Image size must not exceed 5 MB.");
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const clearImage = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setImageFile(null);
    setPreviewUrl(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (title.trim().length < 5) {
      setError("Complaint title must be at least 5 characters.");
      return;
    }
    if (description.trim().length < 10) {
      setError("Complaint description must be at least 10 characters.");
      return;
    }
    if (address.trim().length < 3) {
      setError("Please enter or look up a valid street address/location.");
      return;
    }
    if (!locationConfirmed) {
      setError("Please confirm the pinned map location before submitting.");
      return;
    }

    const formData = new FormData();
    formData.append("title", title.trim());
    formData.append("description", description.trim());
    formData.append("latitude", String(latitude));
    formData.append("longitude", String(longitude));
    formData.append("address", address.trim());
    if (landmark.trim()) formData.append("landmark", landmark.trim());
    if (imageFile) formData.append("image", imageFile);

    setSubmitting(true);
    try {
      const res = await apiClient.post<{
        data: { complaint: Complaint; duplicateCandidates: DuplicateCandidate[] };
      }>("/complaints", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setSubmittedResult(res.data.data);
    } catch (err) {
      setError(extractApiErrorMessage(err, "Failed to submit complaint."));
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedResult) {
    const { complaint, duplicateCandidates } = submittedResult;
    const deptName =
      typeof complaint.departmentId === "object" && complaint.departmentId
        ? complaint.departmentId.name
        : "Pending Manual Review";

    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-7 w-7 text-emerald-600" />
              <div>
                <h1 className="text-xl font-bold text-emerald-950">Complaint Submitted Successfully</h1>
                <p className="text-sm text-emerald-800">
                  Tracking ID:{" "}
                  <strong className="font-mono">{complaint.trackingId}</strong>
                </p>
              </div>
            </div>
            <StatusBadge status={complaint.status} />
          </div>
          <div className="mt-4 flex flex-wrap gap-4 text-sm text-emerald-900">
            <span>
              Assigned Category: <strong>{complaint.category || "Under Review"}</strong>
            </span>
            <span>
              Priority: <strong>{complaint.priority}</strong>
            </span>
            <span>
              Assigned Department: <strong>{deptName}</strong>
            </span>
          </div>
        </div>

        <AiPredictionCard ai={complaint.aiPrediction} />

        {duplicateCandidates.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
            <h2 className="text-sm font-bold text-amber-900">
              Potential Similar Nearby Complaints Detected ({duplicateCandidates.length})
            </h2>
            <p className="mt-1 text-xs text-amber-800">
              Your report has been saved independently and flagged for administrative review alongside:
            </p>
            <ul className="mt-3 space-y-2">
              {duplicateCandidates.map((dup) => (
                <li
                  key={dup.complaintId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs text-slate-700"
                >
                  <span>
                    <strong className="font-mono">{dup.trackingId}</strong> &mdash; {dup.title}
                  </span>
                  <span className="text-slate-500">
                    {dup.geoDistanceMeters}m away &middot; Similarity {(dup.combinedScore * 100).toFixed(0)}%
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <Link
            href={`/citizen/complaints/${complaint._id}`}
            className="rounded-xl bg-civic-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-civic-700"
          >
            Track This Complaint
          </Link>
          <Link
            href="/citizen"
            className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Report a Civic Issue</h1>
        <p className="text-sm text-slate-600">
          Describe the problem (English, Hindi, or Hinglish), attach a clear photograph, and pin the
          exact location on OpenStreetMap.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6" noValidate>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700">
            1. Issue Details
          </h2>

          <div>
            <label htmlFor="title" className="block text-xs font-semibold text-slate-700">
              Complaint Title *
            </label>
            <input
              id="title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Deep crater pothole near Ward 12 School Gate"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-civic-500 focus:outline-none focus:ring-2 focus:ring-civic-500/20"
            />
          </div>

          <div>
            <label htmlFor="description" className="block text-xs font-semibold text-slate-700">
              Detailed Description * (supports English, Hindi & Hinglish)
            </label>
            <textarea
              id="description"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe severity, duration, and impact on commuters or residents..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-civic-500 focus:outline-none focus:ring-2 focus:ring-civic-500/20"
            />
            <p className="mt-1 text-right text-xs text-slate-400">{description.length} / 3000</p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700">
            2. Issue Photograph (Cloudinary Upload, max 5 MB)
          </h2>

          {!previewUrl ? (
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center transition hover:border-civic-500 hover:bg-civic-50/40">
              <ImagePlus className="h-8 w-8 text-civic-600" />
              <span className="mt-2 text-sm font-semibold text-slate-800">
                Click to upload JPEG, PNG, or WebP photo
              </span>
              <span className="mt-1 text-xs text-slate-500">
                Used by MobileNetV2 AI alongside your description for verified routing
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleImageChange}
                className="sr-only"
              />
            </label>
          ) : (
            <div className="flex flex-wrap items-start gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Complaint preview"
                className="h-44 w-64 rounded-xl border border-slate-200 object-cover"
              />
              <div className="space-y-2">
                <p className="text-sm font-semibold text-slate-900">{imageFile?.name}</p>
                <p className="text-xs text-slate-500">
                  {imageFile ? `${(imageFile.size / 1024).toFixed(1)} KB` : ""}
                </p>
                <button
                  type="button"
                  onClick={clearImage}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove Image
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-700">
            3. Pin Location on OpenStreetMap *
          </h2>

          <OpenStreetMapPicker
            latitude={latitude}
            longitude={longitude}
            address={address}
            interactive
            onChange={({ latitude: lat, longitude: lng, address: resolved }) => {
              setLatitude(lat);
              setLongitude(lng);
              if (resolved) setAddress(resolved);
            }}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="address" className="block text-xs font-semibold text-slate-700">
                Street Address / Locality *
              </label>
              <input
                id="address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Ward 12 Main Road, Pune"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-civic-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="landmark" className="block text-xs font-semibold text-slate-700">
                Nearby Landmark (Optional)
              </label>
              <input
                id="landmark"
                type="text"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder="Opposite Primary School"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-civic-500 focus:outline-none"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={locationConfirmed}
              onChange={(e) => setLocationConfirmed(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-civic-600 focus:ring-civic-500"
            />
            <span>I confirm the pinned coordinates and street address are accurate.</span>
          </label>
        </div>

        <div className="flex justify-end gap-3">
          <Link
            href="/citizen"
            className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-civic-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-civic-700 disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            {submitting ? "Running AI Triage & Submitting..." : "Submit Complaint"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function SubmitComplaintPage() {
  return (
    <ProtectedRoute allowedRoles={["citizen"]}>
      <SubmitComplaintContent />
    </ProtectedRoute>
  );
}
