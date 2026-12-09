import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const pushMock = vi.fn();
const replaceMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  usePathname: () => "/citizen",
  useParams: () => ({ id: "cmp123" }),
}));

vi.mock("@/components/OpenStreetMapPicker", () => ({
  OpenStreetMapPicker: ({
    latitude,
    longitude,
    onChange,
  }: {
    latitude: number;
    longitude: number;
    onChange?: (c: { latitude: number; longitude: number; address?: string }) => void;
  }) => (
    <div data-testid="mock-osm-map">
      <span>
        Coords: {latitude}, {longitude}
      </span>
      {onChange && (
        <button
          type="button"
          onClick={() =>
            onChange({
              latitude: 18.525,
              longitude: 73.858,
              address: "Ward 12 Main Road, Pune",
            })
          }
        >
          Pick Mock Location
        </button>
      )}
    </div>
  ),
}));

const apiGetMock = vi.fn();
const apiPostMock = vi.fn();

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    apiClient: {
      get: (...args: unknown[]) => apiGetMock(...args),
      post: (...args: unknown[]) => apiPostMock(...args),
      patch: vi.fn(),
    },
  };
});

import LoginPage from "@/app/login/page";
import RegisterPage from "@/app/register/page";
import CitizenDashboardPage from "@/app/citizen/page";
import SubmitComplaintPage from "@/app/citizen/submit/page";
import ComplaintDetailPage from "@/app/citizen/complaints/[id]/page";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { AuthProvider } from "@/lib/authContext";
import { tokenStorage } from "@/lib/api";

describe("Phase 7 Frontend Authentication & Citizen Flows", () => {
  beforeEach(() => {
    pushMock.mockReset();
    replaceMock.mockReset();
    apiGetMock.mockReset();
    apiPostMock.mockReset();
  });

  it("validates login form and redirects citizen after successful API login", async () => {
    const user = userEvent.setup();
    apiPostMock.mockResolvedValueOnce({
      data: {
        data: {
          user: { id: "u1", name: "Asha", email: "asha@test.com", role: "citizen" },
          accessToken: "acc.token",
          refreshToken: "ref.token",
        },
      },
    });

    render(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    );

    // Submit empty form
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/enter both email and password/i);

    await user.type(screen.getByLabelText(/email address/i), "asha@test.com");
    await user.type(screen.getByLabelText(/password/i), "CitizenPass123");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(apiPostMock).toHaveBeenCalledWith("/auth/login", {
        email: "asha@test.com",
        password: "CitizenPass123",
      });
      expect(pushMock).toHaveBeenCalledWith("/citizen");
    });
  });

  it("enforces strong password rules on citizen registration", async () => {
    const user = userEvent.setup();
    apiPostMock.mockResolvedValueOnce({
      data: {
        data: {
          user: { id: "u2", name: "Ravi", email: "ravi@test.com", role: "citizen" },
          accessToken: "acc2",
          refreshToken: "ref2",
        },
      },
    });

    render(
      <AuthProvider>
        <RegisterPage />
      </AuthProvider>
    );

    await user.type(screen.getByLabelText(/full name/i), "Ravi");
    await user.type(screen.getByLabelText(/email address/i), "ravi@test.com");
    await user.type(screen.getByLabelText(/password/i), "weak");
    await user.click(screen.getByRole("button", { name: /register as citizen/i }));

    expect(screen.getByRole("alert")).toHaveTextContent(/at least 8 characters/i);
    expect(apiPostMock).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText(/password/i));
    await user.type(screen.getByLabelText(/password/i), "StrongPass123");
    await user.click(screen.getByRole("button", { name: /register as citizen/i }));

    await waitFor(() => {
      expect(apiPostMock).toHaveBeenCalledTimes(1);
      expect(pushMock).toHaveBeenCalledWith("/citizen");
    });
  });

  it("redirects unauthenticated users and blocks non-citizen roles in ProtectedRoute", async () => {
    render(
      <AuthProvider>
        <ProtectedRoute allowedRoles={["citizen"]}>
          <div>Secret Citizen Content</div>
        </ProtectedRoute>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/login");
    });
    expect(screen.queryByText("Secret Citizen Content")).not.toBeInTheDocument();

    replaceMock.mockReset();
    tokenStorage.setTokens("officer.tok", "ref");
    apiGetMock.mockResolvedValueOnce({
      data: { data: { id: "off1", name: "Officer", email: "off@test.com", role: "department_officer" } },
    });

    render(
      <AuthProvider>
        <ProtectedRoute allowedRoles={["citizen"]}>
          <div>Secret Citizen Content</div>
        </ProtectedRoute>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith("/department");
    });
  });

  it("renders Citizen Dashboard KPIs and complaint history from backend APIs", async () => {
    tokenStorage.setTokens("cit.tok", "ref");
    apiGetMock.mockImplementation((url: string) => {
      if (url === "/auth/me") {
        return Promise.resolve({
          data: {
            data: {
              id: "u1",
              name: "Asha Kulkarni",
              email: "asha@test.com",
              role: "citizen",
              profile: { city: "Pune", ward: "Ward 12", preferredLanguage: "en" },
            },
          },
        });
      }
      if (url === "/analytics/citizen") {
        return Promise.resolve({
          data: {
            data: {
              totalSubmitted: 3,
              pendingComplaints: 1,
              inProgressComplaints: 1,
              completedComplaints: 1,
              statusBreakdown: {},
              recentStatusHistory: [],
            },
          },
        });
      }
      if (url.startsWith("/complaints/my")) {
        return Promise.resolve({
          data: {
            data: [
              {
                _id: "cmp1",
                trackingId: "CMP-20261209-AA11BB",
                citizenId: "u1",
                title: "Deep pothole near Ward 12 school",
                description: "Dangerous pothole causing skids.",
                category: "Pothole",
                priority: "High",
                departmentId: { _id: "d1", name: "Roads and Public Works Department", code: "ROADS_PWD" },
                status: "Assigned",
                images: [],
                location: { type: "Point", coordinates: [73.8567, 18.5204], address: "Ward 12, Pune" },
                aiPrediction: { classificationVerified: true, manualReviewRequired: false, manualReviewReasons: [] },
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
        <CitizenDashboardPage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("CMP-20261209-AA11BB")).toBeInTheDocument();
      expect(screen.getByText("Deep pothole near Ward 12 school")).toBeInTheDocument();
      expect(screen.getByText("Roads and Public Works Department")).toBeInTheDocument();
      expect(screen.getByText("3")).toBeInTheDocument();
    });
  });

  it("validates complaint submission, submits multipart payload, and renders AI prediction + duplicates", async () => {
    const user = userEvent.setup();
    tokenStorage.setTokens("cit.tok", "ref");
    apiGetMock.mockResolvedValue({
      data: { data: { id: "u1", name: "Asha", email: "asha@test.com", role: "citizen" } },
    });
    apiPostMock.mockResolvedValueOnce({
      data: {
        data: {
          complaint: {
            _id: "cmp99",
            trackingId: "CMP-20261209-99FF00",
            title: "Deep pothole on Station Road",
            description: "Huge crater pothole on Station Road causing accidents.",
            category: "Pothole",
            priority: "High",
            departmentId: { _id: "d1", name: "Roads and Public Works Department", code: "ROADS_PWD" },
            status: "Assigned",
            images: [],
            location: { type: "Point", coordinates: [73.858, 18.525], address: "Ward 12 Main Road, Pune" },
            aiPrediction: {
              imagePredictedCategory: "Pothole",
              textPredictedCategory: "Pothole",
              imageConfidence: 0.96,
              textConfidence: 0.88,
              textPredictedPriority: "High",
              textPriorityConfidence: 0.84,
              agreementStatus: "agreed",
              classificationVerified: true,
              manualReviewRequired: false,
              manualReviewReasons: [],
              recommendedDepartment: "Roads and Public Works Department",
            },
            needsManualReview: false,
            isDuplicateLinked: false,
            reopenedCount: 0,
            createdAt: "2026-12-09T10:00:00Z",
            updatedAt: "2026-12-09T10:00:00Z",
          },
          duplicateCandidates: [
            {
              complaintId: "cmp1",
              trackingId: "CMP-20261209-111111",
              title: "Earlier pothole report",
              status: "Assigned",
              category: "Pothole",
              geoDistanceMeters: 25,
              timeDiffHours: 1.5,
              textSimilarity: 0.72,
              combinedScore: 0.81,
            },
          ],
        },
      },
    });

    render(
      <AuthProvider>
        <SubmitComplaintPage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/report a civic issue/i)).toBeInTheDocument();
    });

    // Click submit without filling -> validation error
    await user.click(screen.getByRole("button", { name: /submit complaint/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/at least 5 characters/i);

    await user.type(screen.getByLabelText(/complaint title/i), "Deep pothole on Station Road");
    await user.type(
      screen.getByLabelText(/detailed description/i),
      "Huge crater pothole on Station Road causing accidents."
    );
    await user.click(screen.getByRole("button", { name: /pick mock location/i }));
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /submit complaint/i }));

    await waitFor(() => {
      expect(screen.getByText("Complaint Submitted Successfully")).toBeInTheDocument();
      expect(screen.getByText("CMP-20261209-99FF00")).toBeInTheDocument();
      expect(screen.getByText(/Verified Agreement/i)).toBeInTheDocument();
      expect(screen.getByText("CMP-20261209-111111")).toBeInTheDocument();
    });
  });

  it("displays completion proofs and supports citizen complaint reopening", async () => {
    const user = userEvent.setup();
    tokenStorage.setTokens("cit.tok", "ref");
    apiGetMock.mockImplementation((url: string) => {
      if (url === "/auth/me") {
        return Promise.resolve({
          data: { data: { id: "u1", name: "Asha", email: "asha@test.com", role: "citizen" } },
        });
      }
      if (url === "/complaints/cmp123") {
        return Promise.resolve({
          data: {
            data: {
              complaint: {
                _id: "cmp123",
                trackingId: "CMP-20261209-ABC123",
                citizenId: "u1",
                title: "Broken streetlight pole",
                description: "Pole light dead near bus stand.",
                category: "Streetlight Damage",
                priority: "High",
                departmentId: { _id: "d4", name: "Electrical and Street Lighting Department", code: "ELEC" },
                status: "Completed",
                images: [],
                location: { type: "Point", coordinates: [73.85, 18.52], address: "Bus Stand" },
                aiPrediction: { classificationVerified: true, manualReviewRequired: false, manualReviewReasons: [] },
                needsManualReview: false,
                isDuplicateLinked: false,
                reopenedCount: 0,
                createdAt: "2026-12-09T10:00:00Z",
                updatedAt: "2026-12-09T12:00:00Z",
              },
              statusHistory: [
                {
                  _id: "h1",
                  complaintId: "cmp123",
                  toStatus: "Completed",
                  changedBy: { _id: "adm1", name: "Admin", email: "adm@test.com", role: "admin" },
                  actorRole: "admin",
                  remarks: "Verified completion proof.",
                  createdAt: "2026-12-09T12:00:00Z",
                },
              ],
              completionProofs: [
                {
                  _id: "p1",
                  complaintId: "cmp123",
                  submittedBy: "off1",
                  description: "Replaced LED luminaire and tested wiring.",
                  images: [{ publicId: "proof1", secureUrl: "/uploads/proof1.jpg" }],
                  verificationStatus: "Verified",
                  submittedAt: "2026-12-09T11:30:00Z",
                },
              ],
            },
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });
    apiPostMock.mockResolvedValueOnce({ data: { success: true } });

    render(
      <AuthProvider>
        <ComplaintDetailPage />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("CMP-20261209-ABC123")).toBeInTheDocument();
      expect(screen.getByText("Replaced LED luminaire and tested wiring.")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /request reopening/i }));
    await user.type(
      screen.getByPlaceholderText(/describe what remains unresolved/i),
      "Light went out again after one night."
    );
    await user.click(screen.getByRole("button", { name: /confirm reopen/i }));

    await waitFor(() => {
      expect(apiPostMock).toHaveBeenCalledWith("/complaints/cmp123/reopen", {
        reason: "Light went out again after one night.",
      });
    });
  });
});
