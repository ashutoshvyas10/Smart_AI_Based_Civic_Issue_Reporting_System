import fs from "fs";
import path from "path";
import { expect, test } from "@playwright/test";

const POTHOLE_TEST_DIR = path.resolve(
  __dirname,
  "../../ml-service/datasets/processed/test/Pothole"
);
const SAMPLE_POTHOLE_IMAGE = path.join(
  POTHOLE_TEST_DIR,
  fs
    .readdirSync(POTHOLE_TEST_DIR)
    .filter((f) => f.toLowerCase().endsWith(".jpg"))
    .sort()[0]
);

test.describe.serial("CivicPulse AI Complete Full-Stack Browser E2E Journey", () => {
  const citizenEmail = `e2e.citizen.${Date.now()}@civic.test`;
  const citizenPassword = "CitizenPass123!";
  let primaryTrackingId = "";
  let primaryComplaintId = "";

  async function logoutViaNavbar(page: import("@playwright/test").Page) {
    await page.getByRole("button", { name: "Logout" }).click();
    await expect(page).toHaveURL(/\/login/);
  }

  async function loginAs(
    page: import("@playwright/test").Page,
    email: string,
    password: string,
    expectedPathPrefix: string
  ) {
    await page.goto("/login");
    await page.locator("#email").fill(email);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: /Sign In/i }).click();
    await expect(page).toHaveURL(new RegExp(expectedPathPrefix));
  }

  test("unauthenticated visitors and unauthorized roles are blocked from protected routes", async ({
    page,
  }) => {
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login/);

    await page.goto("/department");
    await expect(page).toHaveURL(/\/login/);

    await page.goto("/notifications");
    await expect(page).toHaveURL(/\/login/);
  });

  test("citizen registers, submits real ML-triaged complaint + nearby duplicate, checks notifications, and checks dashboard", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      geolocation: { latitude: 12.9716, longitude: 77.5946 },
      permissions: ["geolocation"],
    });
    const page = await context.newPage();

    // 1. Citizen Registration
    await page.goto("/register");
    await page.locator("#name").fill("E2E Priya Nair");
    await page.locator("#reg-email").fill(citizenEmail);
    await page.locator("#reg-password").fill(citizenPassword);
    await page.locator("#city").fill("Bengaluru");
    await page.locator("#ward").fill("Ward 42");
    await page.getByRole("button", { name: /Register as Citizen/i }).click();
    await expect(page).toHaveURL(/\/citizen/);

    // Verify citizen cannot access admin or department consoles
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/citizen/);
    await page.goto("/department");
    await expect(page).toHaveURL(/\/citizen/);

    // 2. Submit First Complaint (Real Image + Real Text + Real GPS -> Real ML Service + Real MongoDB)
    await page.goto("/citizen/submit");
    await page.locator("#title").fill("Deep dangerous pothole on MG Road crossing");
    await page
      .locator("#description")
      .fill(
        "Deep waterlogged pothole on MG Road main junction causing severe traffic slowdown and two wheeler accidents"
      );
    await page.locator('input[type="file"]').setInputFiles(SAMPLE_POTHOLE_IMAGE);
    await page.getByRole("button", { name: /Use My Current Location/i }).click();
    await page.locator("#address").fill("MG Road Metro Junction, Bengaluru");
    await page.locator('input[type="checkbox"]').check();
    await page.getByRole("button", { name: /Submit Complaint/i }).click();

    await expect(page.getByText(/Complaint Submitted Successfully/i)).toBeVisible({
      timeout: 30_000,
    });

    const trackIdEl = page.locator("strong.font-mono").first();
    primaryTrackingId = (await trackIdEl.textContent())?.trim() || "";
    expect(primaryTrackingId).toMatch(/^CMP-/);

    // Click Track This Complaint to capture the MongoDB complaint ID
    await page.getByRole("link", { name: /Track This Complaint/i }).click();
    await expect(page).toHaveURL(/\/citizen\/complaints\/[a-f0-9]{24}/);
    primaryComplaintId = page.url().split("/citizen/complaints/")[1];

    // If ML confidence flagged manual review, assign via Admin before Department step; otherwise already Assigned
    const pageText = await page.textContent("body");
    const isAutoAssigned = pageText?.includes("Roads and Public Works Department");

    // 3. Submit Second Nearby Similar Complaint -> verify Duplicate Detection triggers
    await page.goto("/citizen/submit");
    await page.locator("#title").fill("Deep dangerous pothole on MG Road crossing");
    await page
      .locator("#description")
      .fill(
        "Deep waterlogged pothole on MG Road main junction causing severe traffic slowdown and two wheeler accidents"
      );
    await page.locator('input[type="file"]').setInputFiles(SAMPLE_POTHOLE_IMAGE);
    await page.getByRole("button", { name: /Use My Current Location/i }).click();
    await page.locator("#address").fill("MG Road Metro Junction, Bengaluru");
    await page.locator('input[type="checkbox"]').check();
    await page.getByRole("button", { name: /Submit Complaint/i }).click();

    await expect(page.getByText(/Complaint Submitted Successfully/i)).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText(/Potential Similar Nearby Complaints Detected/i)).toBeVisible();

    // 4. Verify Citizen Dashboard & Notification Center show persisted data
    await page.goto("/citizen");
    await expect(page.getByText(primaryTrackingId).first()).toBeVisible();

    await page.goto("/notifications");
    await expect(page.getByText("Notification Center")).toBeVisible();
    await expect(page.getByText(new RegExp(primaryTrackingId)).first()).toBeVisible();

    // Ensure assigned to ROADS_PWD if ML flagged manual review
    if (!isAutoAssigned) {
      await logoutViaNavbar(page);
      await loginAs(page, "e2e.admin@civic.test", "AdminPass123!", "/admin");
      const assignRow = page.locator("tr", { hasText: primaryTrackingId });
      await assignRow.getByRole("button", { name: /Assign/i }).click();
      const assignDialog = page.getByRole("dialog", { name: new RegExp(`Assign ${primaryTrackingId}`) });
      await assignDialog.locator("#assign-reason").fill("Manual review routed to Roads PWD");
      await assignDialog.getByRole("button", { name: /Confirm Assignment/i }).click();
      await expect(page.getByText(new RegExp(`${primaryTrackingId} assigned successfully`))).toBeVisible();
    }

    await context.close();
  });

  test("department isolation blocks unauthorized officer, authorized officer processes and submits completion proof", async ({
    page,
  }) => {
    // 1. Sanitation Officer cannot see Roads complaint or open it directly
    await loginAs(page, "e2e.sanitation@civic.test", "OfficerPass123!", "/department");
    await expect(page.getByText(primaryTrackingId)).toHaveCount(0);

    await page.goto(`/department/complaints/${primaryComplaintId}`);
    await expect(page.getByText(/assigned to your department/i)).toBeVisible();

    await logoutViaNavbar(page);

    // 2. Roads Officer logs in, Acknowledges, Moves to In Progress, Uploads Completion Evidence
    await loginAs(page, "e2e.roads@civic.test", "OfficerPass123!", "/department");
    await expect(page.getByText(primaryTrackingId).first()).toBeVisible();
    await page
      .locator("tr", { hasText: primaryTrackingId })
      .getByRole("link", { name: /Inspect & Update/i })
      .click();
    await expect(page).toHaveURL(new RegExp(`/department/complaints/${primaryComplaintId}`));

    // Acknowledge
    await page.getByRole("button", { name: /Acknowledge Complaint/i }).click();
    await page.locator("#status-remarks").fill("Inspection crew scheduled for site check.");
    await page.getByRole("button", { name: /Confirm Acknowledged/i }).click();
    await expect(page.getByText("Acknowledged", { exact: true }).first()).toBeVisible();

    // Mark In Progress
    await page.getByRole("button", { name: /Mark In Progress/i }).click();
    await page.locator("#status-remarks").fill("Road repair crew started asphalt patching.");
    await page.getByRole("button", { name: /Confirm In Progress/i }).click();
    await expect(page.getByText("In Progress", { exact: true }).first()).toBeVisible();

    // Submit mandatory Completion Proof -> transitions to Resolved - Awaiting Verification
    await page
      .locator("#completion-description")
      .fill("Patched the crater with hot-mix bitumen and compacted the road surface.");
    await page.locator('input[aria-label="Completion proof images"]').setInputFiles(SAMPLE_POTHOLE_IMAGE);
    await page.getByRole("button", { name: /Submit Completion Evidence/i }).click();

    await expect(
      page.getByText("Resolved - Awaiting Verification", { exact: true }).first()
    ).toBeVisible({ timeout: 20_000 });
  });

  test("admin rejects proof, officer resubmits, admin approves, reviews duplicates/map/citizens/logs, and citizen reopens", async ({
    page,
  }) => {
    // 1. Admin logs in and rejects first completion proof
    await loginAs(page, "e2e.admin@civic.test", "AdminPass123!", "/admin");
    await expect(page.getByText(primaryTrackingId).first()).toBeVisible();

    await page.goto("/admin/verification");
    const targetCard = page.locator("article", { hasText: primaryTrackingId }).first();
    await expect(targetCard).toBeVisible();
    await targetCard.getByRole("button", { name: /Reject Proof/i }).click();

    const rejectModal = page.getByRole("dialog", { name: /Confirm Proof Rejection/i });
    await rejectModal
      .locator("#rejection-reason")
      .fill("Edge compaction is unclear; please upload a wider daytime proof photo.");
    await rejectModal.getByRole("button", { name: /Confirm Rejection/i }).click();
    await expect(page.getByText(/returned to In Progress/i)).toBeVisible();

    await logoutViaNavbar(page);

    // 2. Roads Officer verifies rejection reason & resubmits completion proof
    await loginAs(page, "e2e.roads@civic.test", "OfficerPass123!", "/department");
    await page.goto(`/department/complaints/${primaryComplaintId}`);
    await expect(page.getByText(/Edge compaction is unclear/i).first()).toBeVisible();

    await page
      .locator("#completion-description")
      .fill("Re-compacted road patch edges and verified smooth surface level across full lane.");
    await page.locator('input[aria-label="Completion proof images"]').setInputFiles(SAMPLE_POTHOLE_IMAGE);
    await page.getByRole("button", { name: /Submit Completion Evidence/i }).click();
    await expect(
      page.getByText("Resolved - Awaiting Verification", { exact: true }).first()
    ).toBeVisible({ timeout: 20_000 });

    await logoutViaNavbar(page);

    // 3. Admin approves resubmitted proof -> Completed
    await loginAs(page, "e2e.admin@civic.test", "AdminPass123!", "/admin");
    await page.goto("/admin/verification");
    const pendingCard = page.locator("article", { hasText: primaryTrackingId }).first();
    await pendingCard.getByRole("button", { name: /Approve Proof/i }).click();
    const approveModal = page.getByRole("dialog", { name: /Confirm Proof Approval/i });
    await approveModal.getByRole("button", { name: /Confirm Approval/i }).click();
    await expect(page.getByText(/marked Completed/i).first()).toBeVisible();

    // 4. Duplicate Complaint Review
    await page.goto("/admin/duplicates");
    const dupCard = page.locator("article", { hasText: primaryTrackingId }).first();
    await expect(dupCard).toBeVisible();
    await dupCard.getByRole("button", { name: /Confirm & Link/i }).click();
    const dupModal = page.getByRole("dialog", { name: /Confirm Duplicate Group/i });
    await dupModal.locator("#dup-notes").fill("Verified identical MG Road pothole duplicate.");
    await dupModal.getByRole("button", { name: /Confirm & Link/i }).click();
    await expect(page.getByText(/confirmed and complaints linked/i)).toBeVisible();

    // 5. Interactive Admin Map
    await page.goto("/admin/map");
    await expect(page.getByText(/Map Legend/i)).toBeVisible();
    await expect(page.getByText(/2 mapped complaints/i)).toBeVisible();

    // 6. Citizen Management: inspect history + suspend & reactivate
    await page.goto("/admin/citizens");
    await expect(page.getByText(citizenEmail)).toBeVisible();
    const citRow = page.locator("tr", { hasText: citizenEmail });
    await citRow.getByRole("button", { name: /Profile & History/i }).click();
    const profileModal = page.getByRole("dialog", {
      name: /Citizen Profile and Complaint History/i,
    });
    await expect(profileModal.getByText(primaryTrackingId)).toBeVisible();
    await profileModal.getByRole("button", { name: /Close Citizen Profile Modal/i }).click();

    await citRow.getByRole("button", { name: "Deactivate", exact: true }).click();
    const suspendDialog = page.getByRole("dialog", {
      name: /Confirm Citizen Account Deactivation/i,
    });
    await suspendDialog.locator("#citizen-status-reason").fill("Temporary compliance audit check");
    await suspendDialog.getByRole("button", { name: /Confirm Deactivation/i }).click();
    await expect(page.getByText(/deactivated successfully/i).first()).toBeVisible();

    await citRow.getByRole("button", { name: "Activate", exact: true }).click();
    const activateDialog = page.getByRole("dialog", {
      name: /Confirm Citizen Account Activation/i,
    });
    await activateDialog.getByRole("button", { name: /Confirm Activation/i }).click();
    await expect(page.getByText(/activated successfully/i).first()).toBeVisible();

    // 7. Audit Logs persisted
    await page.goto("/admin/audit-logs");
    await expect(page.getByText("COMPLETION_PROOF_APPROVED").first()).toBeVisible();
    await expect(page.getByText("DUPLICATE_GROUP_CONFIRMED").first()).toBeVisible();
    await expect(page.getByText("CITIZEN_ACTIVATED").first()).toBeVisible();

    await logoutViaNavbar(page);

    // 8. Citizen logs in, views verified completion proof, and requests reopening
    await loginAs(page, citizenEmail, citizenPassword, "/citizen");
    await page.goto(`/citizen/complaints/${primaryComplaintId}`);
    await expect(page.getByText(/Verification: Verified/i).first()).toBeVisible();
    await page.getByRole("button", { name: /Request Reopening/i }).click();
    await page
      .locator('textarea[placeholder*="min 10 characters"]')
      .fill("Patch edge subsided again after heavy evening traffic and water flow.");
    await page.getByRole("button", { name: /Confirm Reopen/i }).click();
    await expect(page.getByText("Reopened", { exact: true }).first()).toBeVisible();
  });
});
