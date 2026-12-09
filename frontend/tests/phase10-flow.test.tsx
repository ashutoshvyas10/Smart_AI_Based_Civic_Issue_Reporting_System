import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const pushMock = vi.fn();
const replaceMock = vi.fn();
let currentPathname = "/admin/map";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: replaceMock }),
  usePathname: () => currentPathname,
}));

vi.mock("@/components/admin/AdminComplaintMap", () => ({
  AdminComplaintMap: ({
    complaints,
    onSelectComplaint,
  }: {
    complaints: Array<{ _id: string; trackingId: string; title: string }>;
    onSelectComplaint: (c: unknown) => void;
  }) => (
    <div data-testid="mock-admin-map">
      <span>{complaints.length} markers</span>
      {complaints.map((c) => (
        <button key={c._id} type="button" onClick={() => onSelectComplaint(c)}>
          Select {c.trackingId}
        </button>
      ))}
    </div>
  ),
}));

vi.mock("@/components/LeafletMapInner", () => ({
  default: ({ latitude, longitude }: { latitude: number; longitude: number }) => (
    <div data-testid="mock-leaflet-inner">
      {latitude},{longitude}
    </div>
  ),
}));

const apiGetMock = vi.fn();
const apiPatchMock = vi.fn();

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    apiClient: {
      get: (...args: unknown[]) => apiGetMock(...args),
      patch: (...args: unknown[]) => apiPatchMock(...args),
    },
  };
});

import AdminCitizensPage from "@/app/admin/citizens/page";
import AdminMapPage from "@/app/admin/map/page";
import NotificationCenterPage from "@/app/notifications/page";
import { OpenStreetMapPicker } from "@/components/OpenStreetMapPicker";
import { tokenStorage } from "@/lib/api";
import { AuthProvider } from "@/lib/authContext";
import { clusterComplaintsByZoom, isValidCivicCoordinates } from "@/lib/geo";
import { Complaint } from "@/types/api";

const ADMIN_USER = {
  id: "adm1",
  name: "Chief Commissioner",
  email: "admin@civicpulse.gov.in",
  role: "admin",
};

const OFFICER_USER = {
  id: "off1",
  name: "Officer Vikram",
  email: "vikram@roads.gov.in",
  role: "department_officer",
};

describe("Phase 10 Admin Map, Notification Center, Citizen Management & OSM Hardening", () => {
  beforeEach(() => {
    currentPathname = "/admin/map";
    pushMock.mockReset();
    replaceMock.mockReset();
    apiGetMock.mockReset();
    apiPatchMock.mockReset();
  });

  it("validates coordinates, handles missing OSM coordinates safely, and clusters nearby markers", () => {
    expect(isValidCivicCoordinates(12.9716, 77.5946)).toBe(true);
    expect(isValidCivicCoordinates(0, 0)).toBe(false);
    expect(isValidCivicCoordinates(95, 77.5)).toBe(false);
    expect(isValidCivicCoordinates(Number.NaN, 77.5)).toBe(false);

    const sampleComplaints = [
      {
        _id: "c1",
        trackingId: "CIV-1",
        title: "Pothole A",
        description: "desc",
        priority: "High",
        status: "Assigned",
        citizenId: "u1",
        images: [],
        aiPrediction: { classificationVerified: true, manualReviewRequired: false, manualReviewReasons: [] },
        needsManualReview: false,
        isDuplicateLinked: false,
        reopenedCount: 0,
        createdAt: "2026-12-09T08:00:00Z",
        updatedAt: "2026-12-09T08:00:00Z",
        location: { type: "Point", coordinates: [77.5946, 12.9716], address: "MG Road" },
      },
      {
        _id: "c2",
        trackingId: "CIV-2",
        title: "Pothole B",
        description: "desc",
        priority: "Medium",
        status: "Submitted",
        citizenId: "u1",
        images: [],
        aiPrediction: { classificationVerified: true, manualReviewRequired: false, manualReviewReasons: [] },
        needsManualReview: false,
        isDuplicateLinked: false,
        reopenedCount: 0,
        createdAt: "2026-12-09T08:10:00Z",
        updatedAt: "2026-12-09T08:10:00Z",
        location: { type: "Point", coordinates: [77.5947, 12.9717], address: "MG Road 2" },
      },
      {
        _id: "c3",
        trackingId: "CIV-3",
        title: "Invalid coords",
        description: "desc",
        priority: "Low",
        status: "Submitted",
        citizenId: "u1",
        images: [],
        aiPrediction: { classificationVerified: true, manualReviewRequired: false, manualReviewReasons: [] },
        needsManualReview: false,
        isDuplicateLinked: false,
        reopenedCount: 0,
        createdAt: "2026-12-09T08:20:00Z",
        updatedAt: "2026-12-09T08:20:00Z",
        location: { type: "Point", coordinates: [0, 0], address: "Missing GPS" },
      },
    ] as Complaint[];

    const zoomedOut = clusterComplaintsByZoom(sampleComplaints, 10);
    expect(zoomedOut.invalidCount).toBe(1);
    expect(zoomedOut.clusters.length).toBe(1);
    expect(zoomedOut.clusters[0].complaints.length).toBe(2);

    const streetZoom = clusterComplaintsByZoom(sampleComplaints, 16);
    expect(streetZoom.invalidCount).toBe(1);
    expect(streetZoom.clusters.length).toBe(2);

    render(
      <OpenStreetMapPicker
        latitude={0}
        longitude={0}
        address="Fallback Ward 9"
        interactive={false}
      />
    );
    expect(screen.getByText(/Map preview unavailable/i)).toBeInTheDocument();
    expect(screen.getByText(/Fallback Ward 9/i)).toBeInTheDocument();
  });

  it("renders interactive admin map, filters complaints, handles missing coordinates, and opens issue detail panel", async () => {
    const user = userEvent.setup();
    tokenStorage.setTokens("adm.tok", "ref");

    apiGetMock.mockImplementation((url: string) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: ADMIN_USER } });
      if (url === "/admin/departments") {
        return Promise.resolve({
          data: {
            data: [{ _id: "d1", name: "Roads and Public Works Department", code: "ROADS_PWD", isActive: true }],
          },
        });
      }
      if (url.startsWith("/admin/complaints")) {
        return Promise.resolve({
          data: {
            data: [
              {
                _id: "cmp_map_1",
                trackingId: "CIV-2026-0701",
                title: "Broken divider near Trinity Circle",
                description: "Damaged kerb and pothole",
                category: "Pothole",
                priority: "High",
                status: "Assigned",
                departmentId: { _id: "d1", name: "Roads and Public Works Department", code: "ROADS_PWD" },
                images: [],
                location: { type: "Point", coordinates: [77.619, 12.972], address: "Trinity Circle" },
                createdAt: "2026-12-09T09:00:00Z",
              },
              {
                _id: "cmp_map_bad",
                trackingId: "CIV-2026-0702",
                title: "Missing coords record",
                description: "No GPS fix",
                category: "Garbage",
                priority: "Low",
                status: "Submitted",
                images: [],
                location: { type: "Point", coordinates: [0, 0], address: "Unknown" },
                createdAt: "2026-12-09T09:10:00Z",
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    render(
      <AuthProvider>
        <AdminMapPage />
      </AuthProvider>
    );

    expect(await screen.findByText(/1 markers/i)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/1 complaint\(s\) omitted from map view/i);

    await user.selectOptions(screen.getByLabelText(/Department/i), "d1");
    await waitFor(() => {
      expect(apiGetMock).toHaveBeenCalledWith(expect.stringContaining("departmentId=d1"));
    });

    await user.click(screen.getByRole("button", { name: /Select CIV-2026-0701/i }));
    expect(screen.getByText("Broken divider near Trinity Circle")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open Full Complaint Inspection/i })).toHaveAttribute(
      "href",
      "/admin/complaints/cmp_map_1"
    );
  });

  it("supports notification filtering, mark-read, mark-all-read, and role-based issue navigation", async () => {
    const user = userEvent.setup();
    currentPathname = "/notifications";
    tokenStorage.setTokens("off.tok", "ref");

    apiGetMock.mockImplementation((url: string) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: OFFICER_USER } });
      if (url.startsWith("/notifications")) {
        return Promise.resolve({
          data: {
            data: [
              {
                _id: "n1",
                type: "COMPLAINT_ASSIGNED",
                title: "New complaint assigned",
                message: "CIV-2026-0800 routed to Roads",
                isRead: false,
                createdAt: "2026-12-09T10:00:00Z",
                complaintId: {
                  _id: "cmp800",
                  trackingId: "CIV-2026-0800",
                  title: "Sinkhole near market",
                  status: "Assigned",
                },
              },
            ],
            meta: { unreadCount: 1, pagination: { page: 1, limit: 15, total: 1, totalPages: 1 } },
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    apiPatchMock.mockResolvedValue({ data: { data: {} } });

    render(
      <AuthProvider>
        <NotificationCenterPage />
      </AuthProvider>
    );

    expect(await screen.findByText("New complaint assigned")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/Event Type/i), "COMPLAINT_ASSIGNED");
    await waitFor(() => {
      expect(apiGetMock).toHaveBeenCalledWith(expect.stringContaining("type=COMPLAINT_ASSIGNED"));
    });

    await user.click(screen.getByRole("button", { name: /Open Issue/i }));
    await waitFor(() => {
      expect(apiPatchMock).toHaveBeenCalledWith("/notifications/n1/read");
      expect(pushMock).toHaveBeenCalledWith("/department/complaints/cmp800");
    });
  });

  it("lists citizens, opens profile complaint history, and deactivates accounts with confirmation", async () => {
    const user = userEvent.setup();
    currentPathname = "/admin/citizens";
    tokenStorage.setTokens("adm.tok", "ref");

    apiGetMock.mockImplementation((url: string) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: ADMIN_USER } });
      if (url.startsWith("/admin/citizens/cit1")) {
        return Promise.resolve({
          data: {
            data: {
              citizen: {
                _id: "cit1",
                name: "Asha Rao",
                email: "asha@test.com",
                phone: "9876543210",
                role: "citizen",
                isActive: true,
                createdAt: "2026-12-01T10:00:00Z",
                profile: { ward: "Ward 42", city: "Bengaluru", address: "Indiranagar", preferredLanguage: "en" },
                complaintsCount: 1,
              },
              complaints: [
                {
                  _id: "cmp1",
                  trackingId: "CIV-2026-0001",
                  title: "Water pipe leak",
                  status: "Completed",
                  priority: "High",
                  createdAt: "2026-12-02T10:00:00Z",
                },
              ],
            },
          },
        });
      }
      if (url.startsWith("/admin/citizens")) {
        return Promise.resolve({
          data: {
            data: [
              {
                _id: "cit1",
                name: "Asha Rao",
                email: "asha@test.com",
                role: "citizen",
                isActive: true,
                createdAt: "2026-12-01T10:00:00Z",
                profile: { ward: "Ward 42", city: "Bengaluru" },
                complaintsCount: 1,
              },
            ],
            meta: { pagination: { page: 1, limit: 15, total: 1, totalPages: 1 } },
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    apiPatchMock.mockResolvedValueOnce({
      data: { message: "Citizen account deactivated successfully." },
    });

    render(
      <AuthProvider>
        <AdminCitizensPage />
      </AuthProvider>
    );

    expect(await screen.findByText("Asha Rao")).toBeInTheDocument();

    // Open profile & complaint history modal
    await user.click(screen.getByRole("button", { name: /Profile & History/i }));
    const profileModal = await screen.findByRole("dialog", { name: /Citizen Profile and Complaint History/i });
    expect(await within(profileModal).findByText("CIV-2026-0001")).toBeInTheDocument();
    await user.click(within(profileModal).getByRole("button", { name: /Close Citizen Profile Modal/i }));

    // Open deactivation confirmation dialog
    await user.click(screen.getByRole("button", { name: /Deactivate/i }));
    const confirmModal = await screen.findByRole("dialog", { name: /Confirm Citizen Account Deactivation/i });
    await user.type(within(confirmModal).getByLabelText(/Audit Reason/i), "Repeated duplicate spam");
    await user.click(within(confirmModal).getByRole("button", { name: /Confirm Deactivation/i }));

    await waitFor(() => {
      expect(apiPatchMock).toHaveBeenCalledWith("/admin/citizens/cit1/status", {
        isActive: false,
        reason: "Repeated duplicate spam",
      });
    });
    expect(await screen.findByText(/Citizen account deactivated successfully/i)).toBeInTheDocument();
  });
});
