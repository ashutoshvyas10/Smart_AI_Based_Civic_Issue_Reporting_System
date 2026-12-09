import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const pushMock = vi.fn();
const replaceMock = vi.fn();
let currentPathname = "/admin";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  usePathname: () => currentPathname,
}));

const apiGetMock = vi.fn();
const apiPostMock = vi.fn();
const apiPatchMock = vi.fn();
const apiPutMock = vi.fn();

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    apiClient: {
      get: (...args: unknown[]) => apiGetMock(...args),
      post: (...args: unknown[]) => apiPostMock(...args),
      patch: (...args: unknown[]) => apiPatchMock(...args),
      put: (...args: unknown[]) => apiPutMock(...args),
    },
  };
});

import AdminAuditLogsPage from "@/app/admin/audit-logs/page";
import AdminDepartmentsPage from "@/app/admin/departments/page";
import AdminDuplicatesPage from "@/app/admin/duplicates/page";
import AdminDashboardPage from "@/app/admin/page";
import AdminVerificationConsolePage from "@/app/admin/verification/page";
import { tokenStorage } from "@/lib/api";
import { AuthProvider } from "@/lib/authContext";

const ADMIN_USER = {
  id: "adm1",
  name: "Chief Commissioner",
  email: "admin@civicpulse.gov.in",
  role: "admin",
};

const SAMPLE_ANALYTICS = {
  totalComplaints: 42,
  pendingComplaints: 8,
  inProgressComplaints: 11,
  awaitingVerificationComplaints: 5,
  completedComplaints: 16,
  rejectedCompletionProofs: 2,
  averageResolutionHours: 18.5,
  statusBreakdown: { Completed: 16, "In Progress": 11 },
  departmentStats: [
    {
      departmentId: "d1",
      departmentName: "Roads and Public Works Department",
      departmentCode: "ROADS_PWD",
      total: 20,
      completed: 10,
      awaitingVerification: 2,
      inProgress: 5,
      pending: 3,
      avgResolutionHours: 16.2,
    },
  ],
  categoryDistribution: [
    { category: "Pothole", count: 20 },
    { category: "Garbage", count: 12 },
  ],
  priorityDistribution: [
    { priority: "High", count: 14 },
    { priority: "Medium", count: 20 },
  ],
  monthlyTrends: [{ month: "2026-12", total: 42, completed: 16 }],
};

describe("Phase 9 Admin Console, Verification, Duplicates, Departments & Audit Logs", () => {
  beforeEach(() => {
    currentPathname = "/admin";
    pushMock.mockReset();
    replaceMock.mockReset();
    apiGetMock.mockReset();
    apiPostMock.mockReset();
    apiPatchMock.mockReset();
    apiPutMock.mockReset();
  });

  it("blocks citizens and department officers from accessing /admin", async () => {
    tokenStorage.setTokens("cit.tok", "ref");
    apiGetMock.mockResolvedValueOnce({
      data: { data: { id: "c1", name: "Rohan", email: "rohan@test.com", role: "citizen" } },
    });

    const { unmount } = render(
      <AuthProvider>
        <AdminDashboardPage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/citizen");
    });
    expect(screen.queryByText("Municipal Admin Console")).not.toBeInTheDocument();
    unmount();

    replaceMock.mockReset();
    apiGetMock.mockReset();
    tokenStorage.setTokens("off.tok", "ref");
    apiGetMock.mockResolvedValueOnce({
      data: {
        data: { id: "o1", name: "Vikram", email: "v@roads.gov.in", role: "department_officer" },
      },
    });

    render(
      <AuthProvider>
        <AdminDashboardPage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/department");
    });
  });

  it("renders analytics KPIs, department stats, complaint queue, and submits complaint assignment", async () => {
    const user = userEvent.setup();
    tokenStorage.setTokens("adm.tok", "ref");

    apiGetMock.mockImplementation((url: string) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: ADMIN_USER } });
      if (url === "/analytics/admin") return Promise.resolve({ data: { data: SAMPLE_ANALYTICS } });
      if (url === "/admin/departments") {
        return Promise.resolve({
          data: {
            data: [
              { _id: "d1", name: "Roads and Public Works Department", code: "ROADS_PWD", isActive: true, slaHours: 48 },
            ],
          },
        });
      }
      if (url === "/admin/officers") {
        return Promise.resolve({
          data: {
            data: [
              {
                _id: "offp1",
                userId: { _id: "uoff1", name: "Officer Meera", email: "meera@pwd.gov", role: "department_officer", isActive: true },
                departmentId: { _id: "d1", name: "Roads and Public Works Department", code: "ROADS_PWD", isActive: true },
                designation: "AE Roads",
                isAvailable: true,
              },
            ],
          },
        });
      }
      if (url.startsWith("/admin/complaints")) {
        return Promise.resolve({
          data: {
            data: [
              {
                _id: "cmp901",
                trackingId: "CIV-2026-0901",
                title: "Deep crater near bus depot",
                description: "Dangerous sinkhole blocking buses",
                category: "Pothole",
                priority: "High",
                status: "Under Review",
                departmentId: { _id: "d1", name: "Roads and Public Works Department", code: "ROADS_PWD" },
                images: [],
                location: { type: "Point", coordinates: [77.6, 12.97], address: "Kempegowda Bus Stand" },
                aiPrediction: { classificationVerified: false, manualReviewRequired: true, manualReviewReasons: ["Low image confidence"] },
                needsManualReview: true,
                isDuplicateLinked: false,
                reopenedCount: 0,
                createdAt: "2026-12-08T10:00:00Z",
                updatedAt: "2026-12-08T10:00:00Z",
              },
            ],
            meta: { pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } },
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    apiPatchMock.mockResolvedValueOnce({ data: { data: {} } });

    render(
      <AuthProvider>
        <AdminDashboardPage />
      </AuthProvider>
    );

    expect(await screen.findByText("42")).toBeInTheDocument();
    expect(screen.getByText("18.5 hrs")).toBeInTheDocument();
    expect(screen.getByText("CIV-2026-0901")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Assign/i }));
    const dialog = await screen.findByRole("dialog", { name: /Assign CIV-2026-0901/i });
    await user.type(within(dialog).getByLabelText(/Routing \/ Reassignment Reason/i), "Verified high-priority arterial road hazard");
    await user.click(within(dialog).getByRole("button", { name: /Confirm Assignment/i }));

    await waitFor(() => {
      expect(apiPatchMock).toHaveBeenCalledWith(
        "/admin/complaints/cmp901/assign",
        expect.objectContaining({
          departmentId: "d1",
          reason: "Verified high-priority arterial road hazard",
        })
      );
    });
    expect(await screen.findByText(/CIV-2026-0901 assigned successfully/i)).toBeInTheDocument();
  });

  it("verifies and rejects completion proofs with mandatory reason and confirmation modal", async () => {
    const user = userEvent.setup();
    currentPathname = "/admin/verification";
    tokenStorage.setTokens("adm.tok", "ref");

    apiGetMock.mockImplementation((url: string) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: ADMIN_USER } });
      if (url.startsWith("/admin/completion-proofs")) {
        return Promise.resolve({
          data: {
            data: [
              {
                _id: "prf100",
                complaintId: {
                  _id: "cmp901",
                  trackingId: "CIV-2026-0901",
                  title: "Broken streetlight on 4th Cross",
                  description: "Lamp post flickering and dark",
                  status: "Resolved - Awaiting Verification",
                  priority: "High",
                  category: "Streetlight Damage",
                },
                departmentId: { _id: "d4", name: "Electrical and Street Lighting Department", code: "ELEC_LIGHT" },
                submittedBy: { _id: "uoff", name: "Officer Arun", email: "arun@elec.gov" },
                description: "Replaced LED luminaire and driver unit.",
                images: [{ publicId: "p1", secureUrl: "https://cdn.example/fixed.jpg", originalName: "fixed.jpg" }],
                verificationStatus: "Pending",
                submittedAt: "2026-12-09T09:00:00Z",
              },
            ],
            meta: { pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } },
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    apiPatchMock
      .mockRejectedValueOnce(new Error("Backend verification error"))
      .mockResolvedValueOnce({
        data: { message: "Completion proof rejected and complaint returned to In Progress." },
      });

    render(
      <AuthProvider>
        <AdminVerificationConsolePage />
      </AuthProvider>
    );

    expect(await screen.findByText(/Replaced LED luminaire/i)).toBeInTheDocument();

    // Test Approve failure does NOT show false success
    await user.click(screen.getByRole("button", { name: /Approve Proof/i }));
    const approveModal = await screen.findByRole("dialog", { name: /Confirm Proof Approval/i });
    await user.click(within(approveModal).getByRole("button", { name: /Confirm Approval/i }));
    expect(await within(approveModal).findByText(/Backend verification error/i)).toBeInTheDocument();
    await user.click(within(approveModal).getByRole("button", { name: /Cancel/i }));

    // Test Reject enforces >=5 char reason
    await user.click(screen.getByRole("button", { name: /Reject Proof/i }));
    const rejectModal = await screen.findByRole("dialog", { name: /Confirm Proof Rejection/i });
    await user.type(within(rejectModal).getByLabelText(/Mandatory Rejection Reason/i), "bad");
    await user.click(within(rejectModal).getByRole("button", { name: /Confirm Rejection/i }));
    expect(
      await within(rejectModal).findByText(/must be at least 5 characters/i)
    ).toBeInTheDocument();

    await user.clear(within(rejectModal).getByLabelText(/Mandatory Rejection Reason/i));
    await user.type(
      within(rejectModal).getByLabelText(/Mandatory Rejection Reason/i),
      "Photo is blurred and pole number is not visible."
    );
    await user.click(within(rejectModal).getByRole("button", { name: /Confirm Rejection/i }));

    await waitFor(() => {
      expect(apiPatchMock).toHaveBeenLastCalledWith("/admin/completion-proofs/prf100/verify", {
        decision: "reject",
        rejectionReason: "Photo is blurred and pole number is not visible.",
      });
    });
    expect(await screen.findByText(/returned to In Progress/i)).toBeInTheDocument();
  });

  it("reviews duplicate complaint groups by confirming and preserving all reports", async () => {
    const user = userEvent.setup();
    currentPathname = "/admin/duplicates";
    tokenStorage.setTokens("adm.tok", "ref");

    apiGetMock.mockImplementation((url: string) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: ADMIN_USER } });
      if (url.startsWith("/admin/duplicates")) {
        return Promise.resolve({
          data: {
            data: [
              {
                _id: "grp1",
                status: "Flagged",
                signals: {
                  textSimilarity: 0.91,
                  geoDistanceMeters: 18,
                  timeDiffHours: 1.5,
                  imagePhashDistance: 2,
                  combinedScore: 0.89,
                },
                primaryComplaintId: {
                  _id: "c1",
                  trackingId: "CIV-2026-0011",
                  title: "Burst water main on Residency Road",
                  description: "Clean water flooding pavement",
                  category: "Water Leakage",
                  priority: "High",
                  status: "Assigned",
                  createdAt: "2026-12-09T08:00:00Z",
                  location: { type: "Point", coordinates: [77.6, 12.97], address: "Residency Road" },
                },
                memberComplaintIds: [
                  {
                    _id: "c2",
                    trackingId: "CIV-2026-0012",
                    title: "Water main burst near Residency circle",
                    description: "Heavy water leakage on pavement",
                    category: "Water Leakage",
                    priority: "High",
                    status: "Submitted",
                    isDuplicateLinked: false,
                    createdAt: "2026-12-09T09:30:00Z",
                    location: { type: "Point", coordinates: [77.6001, 12.9701], address: "Residency Circle" },
                  },
                ],
                createdAt: "2026-12-09T09:30:00Z",
                updatedAt: "2026-12-09T09:30:00Z",
              },
            ],
            meta: { pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } },
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    apiPatchMock.mockResolvedValueOnce({
      data: { message: "Duplicate complaint group confirmed and complaints linked." },
    });

    render(
      <AuthProvider>
        <AdminDuplicatesPage />
      </AuthProvider>
    );

    expect(await screen.findByText("CIV-2026-0011")).toBeInTheDocument();
    expect(screen.getByText("CIV-2026-0012")).toBeInTheDocument();
    expect(screen.getByText(/Combined Score: 89%/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Confirm & Link/i }));
    const modal = await screen.findByRole("dialog", { name: /Confirm Duplicate Group/i });
    await user.type(within(modal).getByLabelText(/Reviewer Notes/i), "Confirmed same burst valve.");
    await user.click(within(modal).getByRole("button", { name: /Confirm & Link/i }));

    await waitFor(() => {
      expect(apiPatchMock).toHaveBeenCalledWith("/admin/duplicates/grp1/review", {
        decision: "confirm",
        notes: "Confirmed same burst valve.",
      });
    });
    expect(await screen.findByText(/confirmed and complaints linked/i)).toBeInTheDocument();
  });

  it("manages category routing, departments, officers, and views audit logs", async () => {
    const user = userEvent.setup();
    currentPathname = "/admin/departments";
    tokenStorage.setTokens("adm.tok", "ref");

    apiGetMock.mockImplementation((url: string) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: ADMIN_USER } });
      if (url === "/admin/departments") {
        return Promise.resolve({
          data: {
            data: [
              { _id: "d1", name: "Roads and Public Works Department", code: "ROADS_PWD", slaHours: 48, isActive: true },
            ],
          },
        });
      }
      if (url === "/admin/routing") {
        return Promise.resolve({
          data: {
            data: [
              {
                _id: "r1",
                category: "Pothole",
                departmentId: { _id: "d1", name: "Roads and Public Works Department", code: "ROADS_PWD", isActive: true },
                slaHours: 48,
                isActive: true,
              },
            ],
          },
        });
      }
      if (url === "/admin/officers") {
        return Promise.resolve({
          data: {
            data: [
              {
                _id: "off1",
                userId: { _id: "u1", name: "Officer Kavya", email: "kavya@pwd.gov", role: "department_officer", isActive: true },
                departmentId: { _id: "d1", name: "Roads and Public Works Department", code: "ROADS_PWD", isActive: true },
                designation: "Senior Engineer",
                isAvailable: true,
              },
            ],
          },
        });
      }
      if (url.startsWith("/admin/audit-logs")) {
        return Promise.resolve({
          data: {
            data: [
              {
                _id: "log1",
                action: "COMPLETION_PROOF_APPROVED",
                resourceType: "CompletionProof",
                resourceId: "prf100",
                actorId: { _id: "adm1", name: "Chief Commissioner", email: "admin@civicpulse.gov.in", role: "admin" },
                metadata: { trackingId: "CIV-2026-0901" },
                createdAt: "2026-12-09T11:00:00Z",
              },
            ],
            meta: { pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } },
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    apiPutMock.mockResolvedValueOnce({ data: { data: {} } });

    const { unmount } = render(
      <AuthProvider>
        <AdminDepartmentsPage />
      </AuthProvider>
    );

    expect(await screen.findByText("Officer Kavya")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Save Rule/i }));

    await waitFor(() => {
      expect(apiPutMock).toHaveBeenCalledWith("/admin/routing", {
        category: "Pothole",
        departmentId: "d1",
        slaHours: 48,
        isActive: true,
      });
    });
    expect(await screen.findByText(/Routing rule for Pothole updated/i)).toBeInTheDocument();
    unmount();

    // Render Audit Logs page
    currentPathname = "/admin/audit-logs";
    render(
      <AuthProvider>
        <AdminAuditLogsPage />
      </AuthProvider>
    );

    expect(await screen.findByText("COMPLETION_PROOF_APPROVED")).toBeInTheDocument();
    expect(screen.getByText(/CIV-2026-0901/)).toBeInTheDocument();
  });
});
