"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Bell,
  Building2,
  ClipboardCheck,
  CopyCheck,
  LayoutDashboard,
  Map as MapIcon,
  ShieldAlert,
  Users,
} from "lucide-react";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useAuth } from "@/lib/authContext";

const ADMIN_NAV = [
  {
    href: "/admin",
    label: "Overview & Complaints",
    icon: LayoutDashboard,
    exact: true,
  },
  {
    href: "/admin/map",
    label: "City Issue Map",
    icon: MapIcon,
    exact: false,
  },
  {
    href: "/admin/verification",
    label: "Proof Verification",
    icon: ClipboardCheck,
    exact: false,
  },
  {
    href: "/admin/duplicates",
    label: "Duplicate Review",
    icon: CopyCheck,
    exact: false,
  },
  {
    href: "/admin/departments",
    label: "Departments & Routing",
    icon: Building2,
    exact: false,
  },
  {
    href: "/admin/citizens",
    label: "Citizen Management",
    icon: Users,
    exact: false,
  },
  {
    href: "/admin/audit-logs",
    label: "Audit Logs",
    icon: Activity,
    exact: false,
  },
  {
    href: "/notifications",
    label: "Notification Center",
    icon: Bell,
    exact: false,
  },
];

export function AdminShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { user } = useAuth();

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      <div className="flex flex-col gap-6 lg:flex-row">
        <aside className="w-full shrink-0 lg:w-64">
          <div className="sticky top-20 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-4 flex items-center gap-2.5 border-b border-slate-100 pb-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-civic-700 text-white">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold uppercase tracking-wider text-civic-700">
                  Admin Governance
                </p>
                <p className="truncate text-xs text-slate-500">{user?.name || "Administrator"}</p>
              </div>
            </div>

            <nav aria-label="Admin Navigation" className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-1">
              {ADMIN_NAV.map((item) => {
                const Icon = item.icon;
                const active = item.exact
                  ? pathname === item.href
                  : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? "bg-civic-50 text-civic-800 ring-1 ring-civic-200"
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${active ? "text-civic-700" : "text-slate-400"}`} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </aside>

        <div className="min-w-0 flex-1 space-y-6">
          {title && (
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                  {title}
                </h1>
                {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
              </div>
              {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
            </div>
          )}

          {children}
        </div>
      </div>
    </ProtectedRoute>
  );
}
