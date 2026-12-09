"use client";

import React from "react";
import { Clock } from "lucide-react";
import { StatusHistoryEntry } from "@/types/api";
import { StatusBadge } from "./StatusBadge";

export function TimelineView({ entries }: { entries: StatusHistoryEntry[] }) {
  if (!entries || entries.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500">
        No status updates recorded yet.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-900">
        <Clock className="h-4 w-4 text-civic-600" />
        Immutable Complaint Status Timeline
      </h3>
      <ol className="relative space-y-4 border-l-2 border-slate-200 pl-5">
        {entries.map((item) => {
          const actorName =
            typeof item.changedBy === "object" && item.changedBy
              ? item.changedBy.name
              : "System";
          return (
            <li key={item._id} className="relative">
              <span className="absolute -left-[27px] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-civic-600" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <StatusBadge status={item.toStatus} />
                  <span className="text-xs text-slate-500">
                    by <strong className="text-slate-700">{actorName}</strong> (
                    {item.actorRole.replace("_", " ")})
                  </span>
                </div>
                <time className="text-xs text-slate-500">
                  {new Date(item.createdAt).toLocaleString()}
                </time>
              </div>
              {item.remarks && (
                <p className="mt-1.5 text-sm text-slate-700">{item.remarks}</p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
