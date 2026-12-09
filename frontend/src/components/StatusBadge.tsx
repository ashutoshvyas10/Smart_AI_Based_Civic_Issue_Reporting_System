"use client";

import React from "react";
import { ComplaintStatus } from "@/types/api";

const STATUS_STYLES: Record<ComplaintStatus, string> = {
  Submitted: "bg-slate-100 text-slate-700 border-slate-300",
  "Under Review": "bg-amber-50 text-amber-800 border-amber-300",
  Assigned: "bg-blue-50 text-blue-800 border-blue-300",
  Acknowledged: "bg-indigo-50 text-indigo-800 border-indigo-300",
  "In Progress": "bg-cyan-50 text-cyan-800 border-cyan-300",
  "Resolved - Awaiting Verification": "bg-purple-50 text-purple-800 border-purple-300",
  Completed: "bg-emerald-50 text-emerald-800 border-emerald-300",
  Rejected: "bg-rose-50 text-rose-800 border-rose-300",
  Reopened: "bg-orange-50 text-orange-800 border-orange-300",
  Duplicate: "bg-zinc-100 text-zinc-700 border-zinc-300",
};

export function StatusBadge({ status }: { status: ComplaintStatus }) {
  const style = STATUS_STYLES[status] || "bg-slate-100 text-slate-700 border-slate-300";
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style}`}
    >
      {status}
    </span>
  );
}
