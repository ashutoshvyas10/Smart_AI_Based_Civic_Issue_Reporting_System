import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const pushMock = vi.fn();
const replaceMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  usePathname: () => "/department",
  useParams: () => ({ id: "cmp500" }),
}));

vi.mock("@/components/OpenStreetMapPicker", () => ({
  OpenStreetMapPicker: ({ address }: { address: string }) => (
    <div data-testid="mock-osm-readonly">{address}</div>
  ),
}));

const apiGetMock = vi.fn();
const apiPostMock = vi.fn();
const apiPatchMock = vi.fn();

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    apiClient: {
      get: (...args: unknown[]) => apiGetMock(...args),
      post: (...args: unknown[]) => apiPostMock(...args),
      patch: (...args: unknown[]) => apiPatchMock(...args),
    },
  };
});

import DepartmentDashboardPage from "@/app/department/page";
import DepartmentComplaintDetailPage from "@/app/department/complaints/[id]/page";
import { tokenStorage } from "@/lib/api";
import { AuthProvider } from "@/lib/authContext";

const OFFICER_USER = {
  id: "off1",
  name: "Officer Vikram",
  email: "vikram@roads.gov.in",
  role: "department_officer",
  departmentId: "dept_roads",
  profile: {
    designation: "Executive Engineer",
    departmentId: { _id: "dept_roads", name: "Roads and Public Works Department", code: "ROADS_PWD" },
  },
};

describe("Phase 8 Department Authority Dashboard & Completion Proof Workflow", () => {
  beforeEach(() => {
    pushMock.mockReset();
    replaceMock.mockReset();
    apiGetMock.mockReset();
    apiPostMock.mockReset();
    apiPatchMock.mockReset();
  });

  it("blocks citizens from accessing /department and redirects to /citizen", async () => {
    tokenStorage.setTokens("cit.tok", "ref");
    apiGetMock.mockResolvedValueOnce({
      data: { data: { id: "cit1", name: "Asha", email: "asha@test.com", role: "citizen" } },
    });

    render(
      <AuthProvider>
        <DepartmentDashboardPage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/citizen");
    });
    expect(screen.queryByText("Department Authority Dashboard")).not.toBeInTheDocument();
  });

  it("renders department analytics KPIs, search, Assigned-to-You badge, and empty/error states", async () => {
    const user = userEvent.setup();
    tokenStorage.setTokens("off.tok", "ref");

    apiGetMock.mockImplementation((url: string) => {
      if (url === "/auth/me") {
        return Promise.resolve({ data: { data: OFFICER_USER } });
      }
      if (url === "/analytics/department") {
        return Promise.resolve({
          data: {
            data: {
              totalAssigned: 9,
              pendingComplaints: 3,
              inProgressComplaints: 2,
              awaitingVerification: 1,
              completedComplaints: 3,
              rejectedProofsCount: 1,
              resolutionStats: { averageResolutionHours: 14.5, minResolutionHours: 6, maxResolutionHours: 24 },
              priorityDistribution: [],
              statusBreakdown: { Assigned: 2, Acknowledged: 1, "In Progress": 2 },
            },
          },
        });
      }
      if (url.startsWith("/department/complaints")) {
        if (url.includes("search=NONE")) {
          return Promise.resolve({
            data: { data: [], meta: { pagination: { page: 1, limit: 10, total: 0, totalPages: 1 } } },
          });
        }
        return Promise.resolve({
          data: {
            data: [
              {
                _id: "cmp500",
                trackingId: "CMP-20261209-ROAD01",
                citizenId: { _id: "c1", name: "Rohan", email: "rohan@test.com" },
                title: "Deep crater pothole on Station Road",
                description: "Large pothole near junction.",
                category: "Pothole",
                priority: "High",
                departmentId: { _id: "dept_roads", name: "Roads and Public Works Department", code: "ROADS_PWD" },
                assignedOfficerId: { _id: "off1", name: "Officer Vikram", email: "vikram@roads.gov.in" },
                status: "Assigned",
                images: [],
                location: { type: "Point", coordinates: [73.85, 18.52], address: "Station Road" },
                aiPrediction: { imageConfidence: 0.94, classificationVerified: true, manualReviewRequired: false, manualReviewReasons: [] },
                needsManualReview: false,
                isDuplicateLinked: false,
                reopenedCount: 0,
                createdAt: "2026-12-09T10:00:00Z",
                updatedAt: "2026-12-09T10:00:00Z",
              },
            ],
            meta: { pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } },
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    render(
      <AuthProvider>
        <DepartmentDashboardPage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Department Authority Dashboard")).toBeInTheDocument();
      expect(screen.getByText("CMP-20261209-ROAD01")).toBeInTheDocument();
      expect(screen.getByText("Assigned to You")).toBeInTheDocument();
      expect(screen.getByText("14.5 hrs")).toBeInTheDocument();
    });

    // Search returning empty state
    await user.type(screen.getByLabelText(/search complaints/i), "NONE");
    await user.click(screen.getByRole("button", { name: /^search$/i }));
    await waitFor(() => {
      expect(screen.getByText(/no complaints match the current department filters/i)).toBeInTheDocument();
    });
  });

  it("displays API error when department officer tries to access unauthorized complaint", async () => {
    tokenStorage.setTokens("off.tok", "ref");
    apiGetMock.mockImplementation((url: string) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: OFFICER_USER } });
      if (url === "/complaints/cmp500") {
        return Promise.reject({
          isAxiosError: true,
          response: { data: { error: { message: "You can only access complaints assigned to your department." } } },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    render(
      <AuthProvider>
        <DepartmentComplaintDetailPage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/assigned to your department/i);
    });
  });

  it("handles status transitions with confirmation and validates/uploads completion proof", async () => {
    const user = userEvent.setup({ applyAccept: false });
    tokenStorage.setTokens("off.tok", "ref");

    let currentStatus = "Assigned";
    let currentProofs: unknown[] = [
      {
        _id: "pr0",
        complaintId: "cmp500",
        submittedBy: "off1",
        description: "Initial fill attempt.",
        images: [{ publicId: "old1", secureUrl: "/uploads/old1.jpg" }],
        verificationStatus: "Rejected",
        rejectionReason: "Edges were not compacted properly.",
        submittedAt: "2026-12-09T09:00:00Z",
      },
    ];

    apiGetMock.mockImplementation((url: string) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: OFFICER_USER } });
      if (url === "/complaints/cmp500") {
        return Promise.resolve({
          data: {
            data: {
              complaint: {
                _id: "cmp500",
                trackingId: "CMP-20261209-ROAD01",
                citizenId: { _id: "c1", name: "Rohan", email: "rohan@test.com" },
                title: "Deep crater pothole",
                description: "Dangerous pothole near school.",
                category: "Pothole",
                priority: "High",
                departmentId: { _id: "dept_roads", name: "Roads and Public Works Department", code: "ROADS_PWD" },
                assignedOfficerId: { _id: "off1", name: "Officer Vikram", email: "vikram@roads.gov.in" },
                status: currentStatus,
                images: [{ publicId: "orig1", secureUrl: "/uploads/orig1.jpg" }],
                location: { type: "Point", coordinates: [73.85, 18.52], address: "Station Road" },
                aiPrediction: { classificationVerified: true, manualReviewRequired: false, manualReviewReasons: [] },
                needsManualReview: false,
                isDuplicateLinked: false,
                reopenedCount: 0,
                createdAt: "2026-12-09T08:00:00Z",
                updatedAt: "2026-12-09T09:00:00Z",
              },
              statusHistory: [],
              completionProofs: currentProofs,
            },
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    apiPatchMock.mockImplementation((_url: string, body: { status: string }) => {
      currentStatus = body.status;
      return Promise.resolve({ data: { success: true, data: { status: currentStatus } } });
    });

    apiPostMock.mockImplementation(() => {
      currentStatus = "Resolved - Awaiting Verification";
      currentProofs = [
        {
          _id: "pr1",
          complaintId: "cmp500",
          submittedBy: "off1",
          description: "Resurfaced pothole with hot-mix asphalt and rolled cleanly.",
          images: [{ publicId: "new1", secureUrl: "/uploads/new1.jpg" }],
          verificationStatus: "Pending",
          submittedAt: "2026-12-09T11:00:00Z",
        },
        ...currentProofs,
      ];
      return Promise.resolve({
        data: {
          data: {
            complaint: { _id: "cmp500", status: currentStatus },
            completionProof: currentProofs[0],
          },
        },
      });
    });

    render(
      <AuthProvider>
        <DepartmentComplaintDetailPage />
      </AuthProvider>
    );

    // 1. Shows rejected proof reason and does NOT show admin approve/reject buttons
    await waitFor(() => {
      expect(screen.getByText(/Edges were not compacted properly/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /approve/i })).not.toBeInTheDocument();

    // 2. Acknowledge complaint via confirmation modal
    await user.click(screen.getByRole("button", { name: /acknowledge complaint/i }));
    await user.type(screen.getByLabelText(/progress remarks/i), "Inspecting site today.");
    await user.click(screen.getByRole("button", { name: /confirm acknowledged/i }));

    await waitFor(() => {
      expect(apiPatchMock).toHaveBeenCalledWith("/department/complaints/cmp500/status", {
        status: "Acknowledged",
        remarks: "Inspecting site today.",
      });
    });

    // 3. Move to In Progress
    await user.click(screen.getByRole("button", { name: /mark in progress/i }));
    await user.click(screen.getByRole("button", { name: /confirm in progress/i }));

    await waitFor(() => {
      expect(apiPatchMock).toHaveBeenCalledWith("/department/complaints/cmp500/status", {
        status: "In Progress",
      });
    });

    // 4. Reject invalid MIME and oversized files before valid upload
    const fileInput = screen.getByLabelText(/completion proof images/i) as HTMLInputElement;
    const badFile = new File(["hello"], "bad.txt", { type: "text/plain" });
    await user.upload(fileInput, badFile);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/unsupported file type/i);
    });

    const hugeBytes = new Uint8Array(5 * 1024 * 1024 + 50);
    const hugeFile = new File([hugeBytes], "huge.jpg", { type: "image/jpeg" });
    await user.upload(fileInput, hugeFile);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/exceeds the 5 mb limit/i);
    });

    // 5. Valid upload moves status to Resolved - Awaiting Verification (never Completed)
    const goodFile = new File(["imgbytes"], "after.jpg", { type: "image/jpeg" });
    await user.upload(fileInput, goodFile);
    await user.type(
      screen.getByLabelText(/work completion description/i),
      "Resurfaced pothole with hot-mix asphalt and rolled cleanly."
    );
    await user.click(screen.getByRole("button", { name: /submit completion evidence/i }));

    await waitFor(() => {
      expect(apiPostMock).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/Pending Verification/i)).toBeInTheDocument();
    });
  });
});
