"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, CheckCheck, Landmark, LogOut, Menu, PlusCircle, ShieldCheck, X } from "lucide-react";
import { apiClient } from "@/lib/api";
import { useAuth } from "@/lib/authContext";
import { NotificationItem } from "@/types/api";

export function Navbar() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiClient.get<{
        data: NotificationItem[];
        meta?: { unreadCount?: number };
      }>("/notifications?limit=10");
      setNotifications(res.data.data || []);
      setUnreadCount(res.data.meta?.unreadCount ?? 0);
    } catch {
      // Ignore transient polling failures
    }
  }, [user]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications, pathname]);

  const handleMarkRead = async (id: string) => {
    try {
      await apiClient.patch(`/notifications/${id}/read`);
      await loadNotifications();
    } catch {
      // Ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiClient.patch("/notifications/read-all");
      await loadNotifications();
    } catch {
      // Ignore
    }
  };

  const handleLogout = async () => {
    await logout();
    router.push("/login");
  };

  const navLinks =
    user?.role === "citizen"
      ? [
          { href: "/citizen", label: "Dashboard" },
          { href: "/citizen/submit", label: "Report Issue" },
          { href: "/notifications", label: "Notifications" },
        ]
      : user?.role === "department_officer"
      ? [
          { href: "/department", label: "Department Queue" },
          { href: "/notifications", label: "Notifications" },
        ]
      : user?.role === "admin"
      ? [
          { href: "/admin", label: "Admin Console" },
          { href: "/notifications", label: "Notifications" },
        ]
      : [];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-civic-700 text-white shadow-sm">
              <Landmark className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-sm font-bold tracking-tight text-slate-900">
                CivicPulse AI
              </span>
              <span className="block text-[11px] font-medium text-slate-500">
                Municipal Grievance Portal
              </span>
            </div>
          </Link>
        </div>

        <nav className="hidden items-center gap-6 md:flex">
          {navLinks.map((item) => {
            const active =
              pathname === item.href || (item.href === "/admin" && pathname.startsWith("/admin"));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`text-sm font-medium transition-colors ${
                  active ? "text-civic-600" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-3">
          {user ? (
            <>
              {user.role === "citizen" && (
                <Link
                  href="/citizen/submit"
                  className="hidden items-center gap-1.5 rounded-lg bg-civic-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-civic-700 sm:inline-flex"
                >
                  <PlusCircle className="h-4 w-4" />
                  Report Issue
                </Link>
              )}

              <div className="relative">
                <button
                  type="button"
                  aria-label="Notifications"
                  onClick={() => {
                    setNotifOpen((prev) => !prev);
                    if (!notifOpen) void loadNotifications();
                  }}
                  className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
                    <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2">
                      <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                        Notifications ({unreadCount} unread)
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="inline-flex items-center gap-1 text-xs font-medium text-civic-600 hover:underline"
                        >
                          <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                        </button>
                      )}
                    </div>
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-500">
                        No notifications yet.
                      </p>
                    ) : (
                      <ul className="max-h-72 space-y-2 overflow-y-auto">
                        {notifications.map((n) => (
                          <li
                            key={n._id}
                            className={`rounded-lg border p-2.5 text-xs ${
                              n.isRead
                                ? "border-slate-100 bg-slate-50 text-slate-600"
                                : "border-civic-100 bg-civic-50/70 text-slate-900"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-semibold">{n.title}</p>
                              {!n.isRead && (
                                <button
                                  type="button"
                                  onClick={() => void handleMarkRead(n._id)}
                                  className="shrink-0 text-[11px] font-medium text-civic-600 hover:underline"
                                >
                                  Mark read
                                </button>
                              )}
                            </div>
                            <p className="mt-1 text-slate-600">{n.message}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="mt-2 border-t border-slate-100 pt-2 text-center">
                      <Link
                        href="/notifications"
                        onClick={() => setNotifOpen(false)}
                        className="text-xs font-semibold text-civic-700 hover:underline"
                      >
                        Open Notification Center
                      </Link>
                    </div>
                  </div>
                )}
              </div>

              <div className="hidden items-center gap-2 border-l border-slate-200 pl-3 md:flex">
                <div className="text-right">
                  <p className="text-xs font-semibold text-slate-900">{user.name}</p>
                  <p className="flex items-center justify-end gap-1 text-[11px] capitalize text-slate-500">
                    <ShieldCheck className="h-3 w-3 text-emerald-600" />
                    {user.role.replace("_", " ")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  aria-label="Logout"
                  className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                href="/login"
                className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className="rounded-lg bg-civic-600 px-3.5 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-civic-700"
              >
                Citizen Register
              </Link>
            </div>
          )}

          <button
            type="button"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
          <div className="flex flex-col gap-2">
            {navLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                {item.label}
              </Link>
            ))}
            {!user ? (
              <>
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg bg-civic-600 px-3 py-2 text-center text-sm font-semibold text-white"
                >
                  Citizen Register
                </Link>
              </>
            ) : (
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="rounded-lg px-3 py-2 text-left text-sm font-medium text-rose-700 hover:bg-rose-50"
              >
                Sign Out ({user.name})
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
