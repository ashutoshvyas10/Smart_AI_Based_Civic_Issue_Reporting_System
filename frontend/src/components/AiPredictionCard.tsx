"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, Cpu } from "lucide-react";
import { AIPrediction } from "@/types/api";

export function AiPredictionCard({ ai }: { ai: AIPrediction }) {
  const imagePct = ai.imageConfidence != null ? `${(ai.imageConfidence * 100).toFixed(1)}%` : "N/A";
  const textPct = ai.textConfidence != null ? `${(ai.textConfidence * 100).toFixed(1)}%` : "N/A";
  const prioPct =
    ai.textPriorityConfidence != null ? `${(ai.textPriorityConfidence * 100).toFixed(1)}%` : "N/A";

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <Cpu className="h-5 w-5 text-civic-600" />
          <h3 className="text-sm font-semibold text-slate-900">AI Classification & Triage Summary</h3>
        </div>
        {ai.classificationVerified ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" /> Verified Agreement
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            <AlertTriangle className="h-3.5 w-3.5" /> Manual Review Flagged
          </span>
        )}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg bg-slate-50 p-3">
          <p className="text-[11px] font-medium uppercase text-slate-500">Image Model (MobileNetV2)</p>
          <p className="mt-1 text-sm font-bold text-slate-900">
            {ai.imagePredictedCategory || "No image provided"}
          </p>
          <p className="text-xs text-slate-600">Confidence: {imagePct}</p>
        </div>

        <div className="rounded-lg bg-slate-50 p-3">
          <p className="text-[11px] font-medium uppercase text-slate-500">Text Model (TF-IDF LR)</p>
          <p className="mt-1 text-sm font-bold text-slate-900">
            {ai.textPredictedCategory || "Unavailable"}
          </p>
          <p className="text-xs text-slate-600">Confidence: {textPct}</p>
        </div>

        <div className="rounded-lg bg-slate-50 p-3">
          <p className="text-[11px] font-medium uppercase text-slate-500">Predicted Priority</p>
          <p className="mt-1 text-sm font-bold text-slate-900">
            {ai.textPredictedPriority || "Medium"}
          </p>
          <p className="text-xs text-slate-600">Confidence: {prioPct}</p>
        </div>

        <div className="rounded-lg bg-slate-50 p-3">
          <p className="text-[11px] font-medium uppercase text-slate-500">AI Routing Recommendation</p>
          <p className="mt-1 text-sm font-bold text-slate-900">
            {ai.recommendedDepartment || "Manual Review Required"}
          </p>
          <p className="text-xs capitalize text-slate-600">
            Status: {ai.agreementStatus?.replace("_", " ") || "unavailable"}
          </p>
        </div>
      </div>

      {ai.warningMessage && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <strong>Review Note:</strong> {ai.warningMessage}
        </div>
      )}
    </div>
  );
}
