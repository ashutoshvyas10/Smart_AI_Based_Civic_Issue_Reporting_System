"use client";

import React from "react";
import dynamic from "next/dynamic";
import { Complaint } from "@/types/api";

const AdminComplaintMapInner = dynamic(() => import("./AdminComplaintMapInner"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[480px] w-full items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 text-sm text-slate-500">
      Loading Interactive City Issue Map...
    </div>
  ),
});

interface AdminComplaintMapProps {
  complaints: Complaint[];
  selectedComplaintId?: string | null;
  onSelectComplaint: (complaint: Complaint) => void;
  onInvalidCountChange?: (count: number) => void;
}

export function AdminComplaintMap(props: AdminComplaintMapProps) {
  return <AdminComplaintMapInner {...props} />;
}
