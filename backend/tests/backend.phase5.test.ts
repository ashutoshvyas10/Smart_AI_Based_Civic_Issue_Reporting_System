import { ChildProcess, spawn } from "child_process";
import fs from "fs";
import path from "path";
import bcrypt from "bcryptjs";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { connectDatabase, disconnectDatabase } from "../src/config/database";
import { env } from "../src/config/env";
import { ROLES } from "../src/constants/roles";
import { AdminAccountModel } from "../src/models/AdminAccount";
import { ComplaintModel } from "../src/models/Complaint";
import { DuplicateComplaintGroupModel } from "../src/models/DuplicateComplaintGroup";
import { UserModel } from "../src/models/User";
import { adminService } from "../src/services/adminService";

const PROJECT_ROOT = path.resolve(__dirname, "../..");
const ML_SERVICE_DIR = path.join(PROJECT_ROOT, "ml-service");
const ML_VENV_PYTHON = path.join(ML_SERVICE_DIR, ".venv", "Scripts", "python.exe");
const TEST_IMAGES_DIR = path.join(ML_SERVICE_DIR, "datasets", "processed", "test");

async function waitForMlHealth(url: string, timeoutMs = 45000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/v1/health`);
      if (res.ok) {
        const body = (await res.json()) as { image_model_loaded: boolean; text_models_loaded: boolean };
        if (body.image_model_loaded && body.text_models_loaded) return;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Timed out waiting for FastAPI ML service health");
}

describe("Phase 5 Backend & MongoDB Integration Suite", () => {
  let mongod: MongoMemoryServer;
  let mlProc: ChildProcess | null = null;
  const mlTestPort = 8029;
  const mlTestUrl = `http://127.0.0.1:${mlTestPort}`;
  const app = createApp();

  let adminToken = "";
  let citizenAToken = "";
  let citizenBToken = "";
  let roadsOfficerToken = "";
  let sanitationOfficerToken = "";
  let roadsDeptId = "";
  let sanitationDeptId = "";
  let potholeImgPath = "";
  let garbageImgPath = "";

  beforeAll(async () => {
    // 1. Start real MongoDB instance via mongodb-memory-server
    mongod = await MongoMemoryServer.create();
    await connectDatabase(mongod.getUri());
    await adminService.ensureDefaultDepartmentsAndRoutings();

    // 2. Seed an admin account directly in test DB (public admin registration is disallowed)
    const adminHash = await bcrypt.hash("AdminPass123", 10);
    const adminUser = await UserModel.create({
      name: "System Admin",
      email: "admin@civic.test",
      passwordHash: adminHash,
      role: ROLES.ADMIN,
    });
    await AdminAccountModel.create({ userId: adminUser._id, adminLevel: "super_admin" });

    // 3. Point ML_SERVICE_URL to live FastAPI test instance
    env.ML_SERVICE_URL = mlTestUrl;
    if (fs.existsSync(ML_VENV_PYTHON)) {
      mlProc = spawn(
        ML_VENV_PYTHON,
        ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", String(mlTestPort)],
        { cwd: ML_SERVICE_DIR, stdio: "ignore" }
      );
      await waitForMlHealth(mlTestUrl);
    }

    potholeImgPath = fs
      .readdirSync(path.join(TEST_IMAGES_DIR, "Pothole"))
      .filter((f) => f.endsWith(".jpg"))
      .map((f) => path.join(TEST_IMAGES_DIR, "Pothole", f))[0];
    garbageImgPath = fs
      .readdirSync(path.join(TEST_IMAGES_DIR, "Garbage"))
      .filter((f) => f.endsWith(".jpg"))
      .map((f) => path.join(TEST_IMAGES_DIR, "Garbage", f))[0];
  }, 120000);

  afterAll(async () => {
    if (mlProc) {
      mlProc.kill();
    }
    await disconnectDatabase();
    if (mongod) {
      await mongod.stop();
    }
  });

  it("exposes OpenAPI spec and health check", async () => {
    const specRes = await request(app).get("/api-docs.json");
    expect(specRes.status).toBe(200);
    expect(specRes.body.openapi).toBe("3.0.3");
    expect(specRes.body.paths["/complaints"]).toBeDefined();

    const healthRes = await request(app).get("/api/v1/health");
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.services.mongodb).toBe("connected");
    expect(healthRes.body.services.mlService).toBe("reachable");
  });

  it("handles citizen registration, password validation, login, refresh, logout, and RBAC", async () => {
    // Weak password rejected
    const weakRes = await request(app).post("/api/v1/auth/register").send({
      name: "Weak User",
      email: "weak@civic.test",
      password: "abc",
    });
    expect(weakRes.status).toBe(400);

    // Register Citizen A
    const regA = await request(app).post("/api/v1/auth/register").send({
      name: "Asha Citizen",
      email: "asha@civic.test",
      password: "CitizenPass123",
      city: "Pune",
    });
    expect(regA.status).toBe(201);
    expect(regA.body.data.accessToken).toBeTruthy();
    expect(regA.body.data.user.role).toBe("citizen");
    expect(regA.body.data.user.passwordHash).toBeUndefined();
    citizenAToken = regA.body.data.accessToken;

    // Duplicate email rejected
    const dupEmail = await request(app).post("/api/v1/auth/register").send({
      name: "Duplicate",
      email: "asha@civic.test",
      password: "CitizenPass123",
    });
    expect(dupEmail.status).toBe(409);

    // Register Citizen B
    const regB = await request(app).post("/api/v1/auth/register").send({
      name: "Ravi Citizen",
      email: "ravi@civic.test",
      password: "CitizenPass123",
    });
    expect(regB.status).toBe(201);
    citizenBToken = regB.body.data.accessToken;

    // Refresh token rotation
    const refreshRes = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: regB.body.data.refreshToken });
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toBeTruthy();

    // Logout revokes refresh token
    const logoutRes = await request(app)
      .post("/api/v1/auth/logout")
      .set("Authorization", `Bearer ${refreshRes.body.data.accessToken}`);
    expect(logoutRes.status).toBe(200);

    const revokedRefresh = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: refreshRes.body.data.refreshToken });
    expect(revokedRefresh.status).toBe(401);

    // Citizen cannot access admin routes
    const forbiddenAdmin = await request(app)
      .get("/api/v1/admin/departments")
      .set("Authorization", `Bearer ${citizenAToken}`);
    expect(forbiddenAdmin.status).toBe(403);

    // Admin login & officer provisioning
    const adminLogin = await request(app).post("/api/v1/auth/login").send({
      email: "admin@civic.test",
      password: "AdminPass123",
    });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.data.accessToken;

    const deptsRes = await request(app)
      .get("/api/v1/admin/departments")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(deptsRes.status).toBe(200);
    const roads = deptsRes.body.data.find((d: { code: string }) => d.code === "ROADS_PWD");
    const sanitation = deptsRes.body.data.find((d: { code: string }) => d.code === "SANITATION_SWM");
    roadsDeptId = roads._id;
    sanitationDeptId = sanitation._id;

    // Provision Roads Officer & Sanitation Officer
    const off1 = await request(app)
      .post("/api/v1/admin/officers")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Roads Officer",
        email: "roads.officer@civic.test",
        password: "OfficerPass123",
        departmentId: roadsDeptId,
        employeeCode: "EMP-ROADS-01",
      });
    expect(off1.status).toBe(201);

    const off2 = await request(app)
      .post("/api/v1/admin/officers")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Sanitation Officer",
        email: "sanitation.officer@civic.test",
        password: "OfficerPass123",
        departmentId: sanitationDeptId,
        employeeCode: "EMP-SAN-01",
      });
    expect(off2.status).toBe(201);

    const loginOff1 = await request(app).post("/api/v1/auth/login").send({
      email: "roads.officer@civic.test",
      password: "OfficerPass123",
    });
    roadsOfficerToken = loginOff1.body.data.accessToken;

    const loginOff2 = await request(app).post("/api/v1/auth/login").send({
      email: "sanitation.officer@civic.test",
      password: "OfficerPass123",
    });
    sanitationOfficerToken = loginOff2.body.data.accessToken;
  });

  it("creates complaint via live ML combined agreement, auto-routes, enforces department access, and handles completion proof", async () => {
    const createRes = await request(app)
      .post("/api/v1/complaints")
      .set("Authorization", `Bearer ${citizenAToken}`)
      .field("title", "Deep crater-like pothole near Ward 12 main road")
      .field(
        "description",
        "Huge deep pothole in the middle of Ward 12 main road causing two-wheeler accidents since yesterday."
      )
      .field("latitude", "18.5204")
      .field("longitude", "73.8567")
      .field("address", "Ward 12 Main Road, Pune")
      .attach("image", potholeImgPath);

    expect(createRes.status).toBe(201);
    const created = createRes.body.data.complaint;
    expect(created.trackingId).toMatch(/^CMP-/);
    expect(created.aiPrediction.agreementStatus).toBe("agreed");
    expect(created.aiPrediction.classificationVerified).toBe(true);
    expect(created.category).toBe("Pothole");
    expect(created.status).toBe("Assigned");
    expect(created.departmentId._id).toBe(roadsDeptId);
    expect(created.needsManualReview).toBe(false);

    // Citizen B cannot view Citizen A's complaint
    const forbiddenCitizen = await request(app)
      .get(`/api/v1/complaints/${created._id}`)
      .set("Authorization", `Bearer ${citizenBToken}`);
    expect(forbiddenCitizen.status).toBe(403);

    // Sanitation officer CANNOT access or update Roads complaint
    const forbiddenOfficer = await request(app)
      .patch(`/api/v1/department/complaints/${created._id}/status`)
      .set("Authorization", `Bearer ${sanitationOfficerToken}`)
      .send({ status: "Acknowledged" });
    expect(forbiddenOfficer.status).toBe(403);

    // Roads officer lists assigned queue and progresses status
    const queueRes = await request(app)
      .get("/api/v1/department/complaints")
      .set("Authorization", `Bearer ${roadsOfficerToken}`);
    expect(queueRes.status).toBe(200);
    expect(queueRes.body.data.some((c: { _id: string }) => c._id === created._id)).toBe(true);

    const ackRes = await request(app)
      .patch(`/api/v1/department/complaints/${created._id}/status`)
      .set("Authorization", `Bearer ${roadsOfficerToken}`)
      .send({ status: "Acknowledged", remarks: "Crew scheduled." });
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.status).toBe("Acknowledged");

    const progRes = await request(app)
      .patch(`/api/v1/department/complaints/${created._id}/status`)
      .set("Authorization", `Bearer ${roadsOfficerToken}`)
      .send({ status: "In Progress", remarks: "Asphalt crew on site." });
    expect(progRes.status).toBe(200);
    expect(progRes.body.data.status).toBe("In Progress");

    // Completion proof WITHOUT images must fail
    const noImgProof = await request(app)
      .post(`/api/v1/department/complaints/${created._id}/completion-proof`)
      .set("Authorization", `Bearer ${roadsOfficerToken}`)
      .field("description", "Pothole repaired and compacted.");
    expect(noImgProof.status).toBe(400);

    // Completion proof WITH image moves status to Resolved - Awaiting Verification (NOT Completed)
    const proofRes = await request(app)
      .post(`/api/v1/department/complaints/${created._id}/completion-proof`)
      .set("Authorization", `Bearer ${roadsOfficerToken}`)
      .field("description", "Filled deep pothole with hot-mix asphalt and compacted road surface.")
      .attach("images", potholeImgPath);
    expect(proofRes.status).toBe(201);
    expect(proofRes.body.data.complaint.status).toBe("Resolved - Awaiting Verification");
    expect(proofRes.body.data.completionProof.verificationStatus).toBe("Pending");
  });

  it("holds conflicting ML predictions for manual review and supports admin assignment", async () => {
    // Garbage image + Water Leakage text -> disagreement
    const conflictRes = await request(app)
      .post("/api/v1/complaints")
      .set("Authorization", `Bearer ${citizenAToken}`)
      .field("title", "Main water pipeline burst near market chowk")
      .field(
        "description",
        "Main drinking water supply pipeline burst wide open flooding homes near Sector 7 chowk since morning."
      )
      .field("latitude", "18.5300")
      .field("longitude", "73.8600")
      .field("address", "Sector 7 Market Chowk")
      .attach("image", garbageImgPath);

    expect(conflictRes.status).toBe(201);
    const complaint = conflictRes.body.data.complaint;
    expect(complaint.aiPrediction.agreementStatus).toBe("disagreed");
    expect(complaint.aiPrediction.manualReviewRequired).toBe(true);
    expect(complaint.needsManualReview).toBe(true);
    expect(complaint.status).toBe("Under Review");
    expect(complaint.departmentId).toBeNull();

    // Admin assigns the conflicted complaint after manual review
    const assignRes = await request(app)
      .patch(`/api/v1/admin/complaints/${complaint._id}/assign`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        departmentId: sanitationDeptId,
        category: "Garbage",
        priority: "High",
        reason: "Verified photo shows severe garbage dump despite mixed text.",
      });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.status).toBe("Assigned");
    expect(assignRes.body.data.needsManualReview).toBe(false);
  });

  it("detects nearby similar complaints without rejecting and supports explicit duplicate linking", async () => {
    // Similar pothole complaint ~30m away from Citizen A's pothole complaint
    const dupCandidateRes = await request(app)
      .post("/api/v1/complaints")
      .set("Authorization", `Bearer ${citizenBToken}`)
      .field("title", "Deep crater-like pothole near Ward 12 main road")
      .field(
        "description",
        "Huge deep pothole on Ward 12 main road causing two-wheeler accidents since yesterday."
      )
      .field("latitude", "18.5206")
      .field("longitude", "73.8568")
      .field("address", "Ward 12 Main Road opposite bus stop")
      .attach("image", potholeImgPath);

    expect(dupCandidateRes.status).toBe(201);
    expect(dupCandidateRes.body.data.duplicateCandidates.length).toBeGreaterThanOrEqual(1);
    const parentId = dupCandidateRes.body.data.duplicateCandidates[0].complaintId;

    const groupsCount = await DuplicateComplaintGroupModel.countDocuments();
    expect(groupsCount).toBeGreaterThanOrEqual(1);

    // Explicit linking by another citizen
    const linkedRes = await request(app)
      .post("/api/v1/complaints")
      .set("Authorization", `Bearer ${citizenBToken}`)
      .field("title", "Same big pothole near Ward 12 main road")
      .field("description", "Another report on the deep pothole at Ward 12 main road causing skids.")
      .field("latitude", "18.5205")
      .field("longitude", "73.8567")
      .field("address", "Ward 12 Main Road")
      .field("linkToDuplicateId", parentId);

    expect(linkedRes.status).toBe(201);
    const linkedComplaint = await ComplaintModel.findById(linkedRes.body.data.complaint._id);
    expect(linkedComplaint?.isDuplicateLinked).toBe(true);
    expect(String(linkedComplaint?.linkedParentComplaintId)).toBe(parentId);
  });

  it("handles ML unavailability, invalid uploads, and invalid requests gracefully", async () => {
    // Unsupported file upload
    const badFileRes = await request(app)
      .post("/api/v1/complaints")
      .set("Authorization", `Bearer ${citizenAToken}`)
      .field("title", "Invalid upload test")
      .field("description", "Testing unsupported upload MIME handling on complaint endpoint.")
      .field("latitude", "18.52")
      .field("longitude", "73.85")
      .field("address", "Pune")
      .attach("image", Buffer.from("not an image"), {
        filename: "test.txt",
        contentType: "text/plain",
      });
    expect(badFileRes.status).toBe(415);

    // Invalid ObjectId
    const badIdRes = await request(app)
      .get("/api/v1/complaints/invalid-id")
      .set("Authorization", `Bearer ${citizenAToken}`);
    expect(badIdRes.status).toBe(400);

    // Unreachable ML service -> flags manual review instead of faking predictions
    const prevUrl = env.ML_SERVICE_URL;
    env.ML_SERVICE_URL = "http://127.0.0.1:59999";
    try {
      const fallbackRes = await request(app)
        .post("/api/v1/complaints")
        .set("Authorization", `Bearer ${citizenAToken}`)
        .field("title", "Streetlight pole sparking near bus stand")
        .field("description", "Streetlight pole wires sparking dangerously near main bus stand at night.")
        .field("latitude", "19.0760")
        .field("longitude", "72.8777")
        .field("address", "Main Bus Stand");

      expect(fallbackRes.status).toBe(201);
      expect(fallbackRes.body.data.complaint.status).toBe("Under Review");
      expect(fallbackRes.body.data.complaint.needsManualReview).toBe(true);
      expect(fallbackRes.body.data.complaint.aiPrediction.conflictStatus).toBe("ml_unavailable");
    } finally {
      env.ML_SERVICE_URL = prevUrl;
    }
  });
});
