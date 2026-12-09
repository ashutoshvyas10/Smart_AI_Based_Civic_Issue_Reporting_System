"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Building2,
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  Route,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import {
  AdminDepartment,
  CategoryRoutingItem,
  DepartmentOfficerRecord,
  IssueCategory,
} from "@/types/api";

function AdminDepartmentsContent() {
  const [departments, setDepartments] = useState<AdminDepartment[]>([]);
  const [routings, setRoutings] = useState<CategoryRoutingItem[]>([]);
  const [officers, setOfficers] = useState<DepartmentOfficerRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Routing edits buffered per category
  const [routingDrafts, setRoutingDrafts] = useState<
    Record<string, { departmentId: string; slaHours: number; isActive: boolean }>
  >({});
  const [savingCategory, setSavingCategory] = useState<string | null>(null);

  // Department Create/Edit modal
  const [deptModal, setDeptModal] = useState<{
    mode: "create" | "edit";
    dept?: AdminDepartment;
  } | null>(null);
  const [deptName, setDeptName] = useState("");
  const [deptCode, setDeptCode] = useState("");
  const [deptDescription, setDeptDescription] = useState("");
  const [deptEmail, setDeptEmail] = useState("");
  const [deptSla, setDeptSla] = useState(48);
  const [deptActive, setDeptActive] = useState(true);
  const [deptSubmitting, setDeptSubmitting] = useState(false);
  const [deptFormError, setDeptFormError] = useState<string | null>(null);

  // Officer Create/Edit modal
  const [officerModal, setOfficerModal] = useState<{
    mode: "create" | "edit";
    officer?: DepartmentOfficerRecord;
  } | null>(null);
  const [offName, setOffName] = useState("");
  const [offEmail, setOffEmail] = useState("");
  const [offPassword, setOffPassword] = useState("");
  const [offDeptId, setOffDeptId] = useState("");
  const [offDesignation, setOffDesignation] = useState("");
  const [offEmployeeCode, setOffEmployeeCode] = useState("");
  const [offAvailable, setOffAvailable] = useState(true);
  const [offActive, setOffActive] = useState(true);
  const [offSubmitting, setOffSubmitting] = useState(false);
  const [offFormError, setOffFormError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [deptRes, routeRes, offRes] = await Promise.all([
        apiClient.get<{ data: AdminDepartment[] }>("/admin/departments"),
        apiClient.get<{ data: CategoryRoutingItem[] }>("/admin/routing"),
        apiClient.get<{ data: DepartmentOfficerRecord[] }>("/admin/officers"),
      ]);

      const deptList = deptRes.data.data || [];
      const routeList = routeRes.data.data || [];
      const officerList = offRes.data.data || [];

      setDepartments(deptList);
      setRoutings(routeList);
      setOfficers(officerList);

      const drafts: Record<string, { departmentId: string; slaHours: number; isActive: boolean }> =
        {};
      for (const r of routeList) {
        const deptId = typeof r.departmentId === "object" ? r.departmentId._id : r.departmentId;
        drafts[r.category] = {
          departmentId: deptId,
          slaHours: r.slaHours ?? 48,
          isActive: r.isActive ?? true,
        };
      }
      setRoutingDrafts(drafts);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveRouting = async (category: IssueCategory) => {
    const draft = routingDrafts[category];
    if (!draft || !draft.departmentId) return;
    setSavingCategory(category);
    setError(null);
    setSuccessBanner(null);
    try {
      await apiClient.put("/admin/routing", {
        category,
        departmentId: draft.departmentId,
        slaHours: Number(draft.slaHours),
        isActive: draft.isActive,
      });
      setSuccessBanner(`Routing rule for ${category} updated.`);
      await loadAll();
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setSavingCategory(null);
    }
  };

  const openCreateDept = () => {
    setDeptModal({ mode: "create" });
    setDeptName("");
    setDeptCode("");
    setDeptDescription("");
    setDeptEmail("");
    setDeptSla(48);
    setDeptActive(true);
    setDeptFormError(null);
  };

  const openEditDept = (dept: AdminDepartment) => {
    setDeptModal({ mode: "edit", dept });
    setDeptName(dept.name);
    setDeptCode(dept.code);
    setDeptDescription(dept.description || "");
    setDeptEmail(dept.contactEmail || "");
    setDeptSla(dept.slaHours ?? 48);
    setDeptActive(dept.isActive);
    setDeptFormError(null);
  };

  const handleDeptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptModal) return;
    setDeptSubmitting(true);
    setDeptFormError(null);
    setSuccessBanner(null);
    try {
      if (deptModal.mode === "create") {
        await apiClient.post("/admin/departments", {
          name: deptName.trim(),
          code: deptCode.trim().toUpperCase(),
          description: deptDescription.trim() || undefined,
          contactEmail: deptEmail.trim() || undefined,
          slaHours: Number(deptSla),
        });
        setSuccessBanner(`Department ${deptName.trim()} created.`);
      } else if (deptModal.dept) {
        await apiClient.patch(`/admin/departments/${deptModal.dept._id}`, {
          name: deptName.trim(),
          description: deptDescription.trim() || undefined,
          contactEmail: deptEmail.trim() || undefined,
          slaHours: Number(deptSla),
          isActive: deptActive,
        });
        setSuccessBanner(`Department ${deptName.trim()} updated.`);
      }
      setDeptModal(null);
      await loadAll();
    } catch (err) {
      setDeptFormError(extractApiErrorMessage(err));
    } finally {
      setDeptSubmitting(false);
    }
  };

  const handleToggleDepartmentActive = async (dept: AdminDepartment) => {
    setError(null);
    setSuccessBanner(null);
    try {
      await apiClient.patch(`/admin/departments/${dept._id}`, {
        isActive: !dept.isActive,
      });
      setSuccessBanner(
        `Department ${dept.name} ${!dept.isActive ? "activated" : "deactivated"}.`
      );
      await loadAll();
    } catch (err) {
      setError(extractApiErrorMessage(err));
    }
  };

  const openCreateOfficer = () => {
    const firstActiveDept = departments.find((d) => d.isActive)?._id || "";
    setOfficerModal({ mode: "create" });
    setOffName("");
    setOffEmail("");
    setOffPassword("");
    setOffDeptId(firstActiveDept);
    setOffDesignation("Field Officer");
    setOffEmployeeCode("");
    setOffAvailable(true);
    setOffActive(true);
    setOffFormError(null);
  };

  const openEditOfficer = (officer: DepartmentOfficerRecord) => {
    setOfficerModal({ mode: "edit", officer });
    setOffName(officer.userId?.name || "");
    setOffEmail(officer.userId?.email || "");
    setOffPassword("");
    setOffDeptId(officer.departmentId?._id || "");
    setOffDesignation(officer.designation || "Field Officer");
    setOffEmployeeCode(officer.employeeCode || "");
    setOffAvailable(officer.isAvailable);
    setOffActive(officer.userId?.isActive ?? true);
    setOffFormError(null);
  };

  const handleOfficerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!officerModal) return;
    setOffSubmitting(true);
    setOffFormError(null);
    setSuccessBanner(null);

    try {
      if (officerModal.mode === "create") {
        await apiClient.post("/admin/officers", {
          name: offName.trim(),
          email: offEmail.trim(),
          password: offPassword,
          departmentId: offDeptId,
          designation: offDesignation.trim() || undefined,
          employeeCode: offEmployeeCode.trim() || undefined,
        });
        setSuccessBanner(`Department officer ${offName.trim()} provisioned.`);
      } else if (officerModal.officer) {
        await apiClient.patch(`/admin/officers/${officerModal.officer._id}`, {
          departmentId: offDeptId,
          designation: offDesignation.trim() || undefined,
          isAvailable: offAvailable,
          isActive: offActive,
        });
        setSuccessBanner(`Officer ${officerModal.officer.userId?.name} updated.`);
      }
      setOfficerModal(null);
      await loadAll();
    } catch (err) {
      setOffFormError(extractApiErrorMessage(err));
    } finally {
      setOffSubmitting(false);
    }
  };

  const handleToggleOfficerActive = async (officer: DepartmentOfficerRecord) => {
    setError(null);
    setSuccessBanner(null);
    try {
      const nextActive = !(officer.userId?.isActive ?? true);
      await apiClient.patch(`/admin/officers/${officer._id}`, {
        isActive: nextActive,
      });
      setSuccessBanner(
        `Officer ${officer.userId?.name} ${nextActive ? "activated" : "deactivated"}.`
      );
      await loadAll();
    } catch (err) {
      setError(extractApiErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Departments, Officers & Category Routing
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Configure category-to-department routing rules, manage civic departments, and provision officers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreateDept}
            className="inline-flex items-center gap-1.5 rounded-lg bg-civic-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-civic-800"
          >
            <Plus className="h-4 w-4" />
            New Department
          </button>
          <button
            type="button"
            onClick={openCreateOfficer}
            className="inline-flex items-center gap-1.5 rounded-lg border border-civic-300 bg-civic-50 px-3.5 py-2 text-xs font-semibold text-civic-800 hover:bg-civic-100"
          >
            <UserPlus className="h-4 w-4" />
            Add Officer
          </button>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>
      {error && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="rounded-md bg-rose-100 px-2.5 py-1 text-xs font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {successBanner && (
        <div
          role="status"
          className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <span>{successBanner}</span>
          <button
            type="button"
            onClick={() => setSuccessBanner(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-civic-600" />
          Loading departments, officers, and routing configuration...
        </div>
      ) : (
        <>
          {/* Category-to-Department Routing */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center gap-2">
              <Route className="h-5 w-5 text-civic-700" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Category-to-Department Routing Rules
                </h2>
                <p className="text-xs text-slate-500">
                  Map each AI-predicted issue category dynamically to a responsible municipal
                  department.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Issue Category</th>
                    <th className="px-3 py-2.5 font-semibold">Target Department</th>
                    <th className="px-3 py-2.5 font-semibold">SLA (Hours)</th>
                    <th className="px-3 py-2.5 font-semibold">Active</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {routings.map((route) => {
                    const draft = routingDrafts[route.category] || {
                      departmentId:
                        typeof route.departmentId === "object"
                          ? route.departmentId._id
                          : route.departmentId,
                      slaHours: route.slaHours,
                      isActive: route.isActive,
                    };
                    return (
                      <tr key={route._id}>
                        <td className="px-3 py-3 font-semibold text-slate-900">
                          {route.category}
                        </td>
                        <td className="px-3 py-3">
                          <select
                            aria-label={`Department for ${route.category}`}
                            value={draft.departmentId}
                            onChange={(e) =>
                              setRoutingDrafts((prev) => ({
                                ...prev,
                                [route.category]: { ...draft, departmentId: e.target.value },
                              }))
                            }
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          >
                            {departments.map((d) => (
                              <option key={d._id} value={d._id}>
                                {d.name} ({d.code}){d.isActive ? "" : " [Inactive]"}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-3">
                          <input
                            type="number"
                            min={1}
                            max={720}
                            aria-label={`SLA hours for ${route.category}`}
                            value={draft.slaHours}
                            onChange={(e) =>
                              setRoutingDrafts((prev) => ({
                                ...prev,
                                [route.category]: {
                                  ...draft,
                                  slaHours: Number(e.target.value) || 48,
                                },
                              }))
                            }
                            className="w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                          />
                        </td>
                        <td className="px-3 py-3">
                          <input
                            type="checkbox"
                            aria-label={`Active routing for ${route.category}`}
                            checked={draft.isActive}
                            onChange={(e) =>
                              setRoutingDrafts((prev) => ({
                                ...prev,
                                [route.category]: { ...draft, isActive: e.target.checked },
                              }))
                            }
                            className="rounded border-slate-300 text-civic-600"
                          />
                        </td>
                        <td className="px-3 py-3 text-right">
                          <button
                            type="button"
                            disabled={savingCategory === route.category}
                            onClick={() => void handleSaveRouting(route.category)}
                            className="rounded-lg bg-civic-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-civic-800 disabled:opacity-50"
                          >
                            {savingCategory === route.category ? "Saving..." : "Save Rule"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Municipal Departments */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center gap-2">
              <Building2 className="h-5 w-5 text-civic-700" />
              <h2 className="text-base font-bold text-slate-900">
                Municipal Departments ({departments.length})
              </h2>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">Department</th>
                    <th className="px-3 py-2.5 font-semibold">Code</th>
                    <th className="px-3 py-2.5 font-semibold">Contact Email</th>
                    <th className="px-3 py-2.5 font-semibold">Default SLA</th>
                    <th className="px-3 py-2.5 font-semibold">Status</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {departments.map((dept) => (
                    <tr key={dept._id} className="hover:bg-slate-50">
                      <td className="px-3 py-3">
                        <div className="font-semibold text-slate-900">{dept.name}</div>
                        {dept.description && (
                          <div className="text-[11px] text-slate-500">{dept.description}</div>
                        )}
                      </td>
                      <td className="px-3 py-3 font-mono font-semibold text-slate-700">
                        {dept.code}
                      </td>
                      <td className="px-3 py-3 text-slate-600">{dept.contactEmail || "—"}</td>
                      <td className="px-3 py-3 text-slate-700">{dept.slaHours ?? 48} hrs</td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            dept.isActive
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {dept.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openEditDept(dept)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleDepartmentActive(dept)}
                            className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                              dept.isActive
                                ? "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                : "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            }`}
                          >
                            {dept.isActive ? "Deactivate" : "Activate"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Department Officers */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center gap-2">
              <Users className="h-5 w-5 text-civic-700" />
              <h2 className="text-base font-bold text-slate-900">
                Department Officers ({officers.length})
              </h2>
            </div>

            {officers.length === 0 ? (
              <p className="text-sm text-slate-500">No department officers provisioned yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Officer</th>
                      <th className="px-3 py-2.5 font-semibold">Department</th>
                      <th className="px-3 py-2.5 font-semibold">Designation</th>
                      <th className="px-3 py-2.5 font-semibold">Availability</th>
                      <th className="px-3 py-2.5 font-semibold">Account</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {officers.map((officer) => {
                      const activeAccount = officer.userId?.isActive ?? true;
                      return (
                        <tr key={officer._id} className="hover:bg-slate-50">
                          <td className="px-3 py-3">
                            <div className="font-semibold text-slate-900">
                              {officer.userId?.name || "Officer"}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {officer.userId?.email}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-slate-700">
                            {officer.departmentId?.name || "Unassigned"}{" "}
                            <span className="text-[11px] text-slate-500">
                              ({officer.departmentId?.code || "—"})
                            </span>
                          </td>
                          <td className="px-3 py-3 text-slate-700">
                            {officer.designation || "Field Officer"}
                            {officer.employeeCode && (
                              <span className="ml-1 font-mono text-[11px] text-slate-500">
                                [{officer.employeeCode}]
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                officer.isAvailable
                                  ? "bg-blue-100 text-blue-800"
                                  : "bg-amber-100 text-amber-800"
                              }`}
                            >
                              {officer.isAvailable ? "Available" : "Unavailable"}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                activeAccount
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-slate-200 text-slate-700"
                              }`}
                            >
                              {activeAccount ? "Active" : "Deactivated"}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right">
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => openEditOfficer(officer)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleOfficerActive(officer)}
                                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                                  activeAccount
                                    ? "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                    : "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                }`}
                              >
                                {activeAccount ? "Deactivate" : "Activate"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* Department Modal */}
      {deptModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={deptModal.mode === "create" ? "Create Department" : "Edit Department"}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <form
            onSubmit={handleDeptSubmit}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {deptModal.mode === "create" ? "Create New Department" : "Edit Department"}
              </h3>
              <button
                type="button"
                aria-label="Close Department Modal"
                onClick={() => setDeptModal(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {deptFormError && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
                {deptFormError}
              </div>
            )}

            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label htmlFor="dept-name" className="block font-semibold text-slate-700">
                  Department Name *
                </label>
                <input
                  id="dept-name"
                  type="text"
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>

              {deptModal.mode === "create" && (
                <div>
                  <label htmlFor="dept-code" className="block font-semibold text-slate-700">
                    Department Code * (uppercase)
                  </label>
                  <input
                    id="dept-code"
                    type="text"
                    value={deptCode}
                    onChange={(e) => setDeptCode(e.target.value.toUpperCase())}
                    placeholder="e.g. STORM_DRAIN"
                    required
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                  />
                </div>
              )}

              <div>
                <label htmlFor="dept-email" className="block font-semibold text-slate-700">
                  Contact Email
                </label>
                <input
                  id="dept-email"
                  type="email"
                  value={deptEmail}
                  onChange={(e) => setDeptEmail(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>

              <div>
                <label htmlFor="dept-sla" className="block font-semibold text-slate-700">
                  Default SLA Hours *
                </label>
                <input
                  id="dept-sla"
                  type="number"
                  min={1}
                  max={720}
                  value={deptSla}
                  onChange={(e) => setDeptSla(Number(e.target.value) || 48)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>

              <div>
                <label htmlFor="dept-desc" className="block font-semibold text-slate-700">
                  Description
                </label>
                <textarea
                  id="dept-desc"
                  rows={2}
                  value={deptDescription}
                  onChange={(e) => setDeptDescription(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>

              {deptModal.mode === "edit" && (
                <label className="inline-flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={deptActive}
                    onChange={(e) => setDeptActive(e.target.checked)}
                    className="rounded border-slate-300 text-civic-600"
                  />
                  Department Active
                </label>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setDeptModal(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={deptSubmitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-civic-700 px-4 py-2 text-xs font-semibold text-white hover:bg-civic-800 disabled:opacity-50"
              >
                {deptSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {deptModal.mode === "create" ? "Create Department" : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Officer Modal */}
      {officerModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={officerModal.mode === "create" ? "Add Department Officer" : "Edit Officer"}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <form
            onSubmit={handleOfficerSubmit}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {officerModal.mode === "create"
                  ? "Provision Department Officer"
                  : `Update ${officerModal.officer?.userId?.name || "Officer"}`}
              </h3>
              <button
                type="button"
                aria-label="Close Officer Modal"
                onClick={() => setOfficerModal(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {offFormError && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
                {offFormError}
              </div>
            )}

            <div className="mt-4 space-y-3 text-xs">
              {officerModal.mode === "create" && (
                <>
                  <div>
                    <label htmlFor="off-name" className="block font-semibold text-slate-700">
                      Full Name *
                    </label>
                    <input
                      id="off-name"
                      type="text"
                      value={offName}
                      onChange={(e) => setOffName(e.target.value)}
                      required
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label htmlFor="off-email" className="block font-semibold text-slate-700">
                      Official Email *
                    </label>
                    <input
                      id="off-email"
                      type="email"
                      value={offEmail}
                      onChange={(e) => setOffEmail(e.target.value)}
                      required
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label htmlFor="off-pass" className="block font-semibold text-slate-700">
                      Temporary Password * (min 8 chars)
                    </label>
                    <input
                      id="off-pass"
                      type="password"
                      value={offPassword}
                      onChange={(e) => setOffPassword(e.target.value)}
                      required
                      minLength={8}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                </>
              )}

              <div>
                <label htmlFor="off-dept" className="block font-semibold text-slate-700">
                  Assigned Department *
                </label>
                <select
                  id="off-dept"
                  value={offDeptId}
                  onChange={(e) => setOffDeptId(e.target.value)}
                  required
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  {departments
                    .filter((d) => d.isActive)
                    .map((d) => (
                      <option key={d._id} value={d._id}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label htmlFor="off-desig" className="block font-semibold text-slate-700">
                  Designation
                </label>
                <input
                  id="off-desig"
                  type="text"
                  value={offDesignation}
                  onChange={(e) => setOffDesignation(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                />
              </div>

              {officerModal.mode === "create" ? (
                <div>
                  <label htmlFor="off-emp" className="block font-semibold text-slate-700">
                    Employee Code (optional)
                  </label>
                  <input
                    id="off-emp"
                    type="text"
                    value={offEmployeeCode}
                    onChange={(e) => setOffEmployeeCode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
              ) : (
                <div className="flex flex-col gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={offAvailable}
                      onChange={(e) => setOffAvailable(e.target.checked)}
                      className="rounded border-slate-300 text-civic-600"
                    />
                    Available for new complaint assignments
                  </label>
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={offActive}
                      onChange={(e) => setOffActive(e.target.checked)}
                      className="rounded border-slate-300 text-civic-600"
                    />
                    Account Active
                  </label>
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-200 pt-3">
              <button
                type="button"
                onClick={() => setOfficerModal(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={offSubmitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-civic-700 px-4 py-2 text-xs font-semibold text-white hover:bg-civic-800 disabled:opacity-50"
              >
                {offSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {officerModal.mode === "create" ? "Create Officer" : "Save Officer"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function AdminDepartmentsPage() {
  return (
    <AdminShell>
      <AdminDepartmentsContent />
    </AdminShell>
  );
}
