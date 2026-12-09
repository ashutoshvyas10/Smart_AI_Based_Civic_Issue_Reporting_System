import bcrypt from "bcryptjs";
import { MongoMemoryServer } from "mongodb-memory-server";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { connectDatabase, disconnectDatabase } from "../src/config/database";
import { env } from "../src/config/env";
import { ROLES } from "../src/constants/roles";
import { AdminAccountModel } from "../src/models/AdminAccount";
import { ComplaintModel } from "../src/models/Complaint";
import { UserModel } from "../src/models/User";
import { adminService } from "../src/services/adminService";

describe("Phase 9 Admin Governance, Duplicate Review, Department/Officer CRUD & Audit Logs", () => {
  let mongod: MongoMemoryServer;
  const app = createApp();

  let adminToken = "";
  let citizenToken = "";
  let officerToken = "";
  let roadsDeptId = "";
  let sanitationDeptId = "";
  let officerProfileId = "";
  let sampleJpegBuffer: Buffer;
  let primaryComplaintId = "";
  let secondComplaintId = "";
  let duplicateGroupId = "";

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDatabase(mongod.getUri());
    await adminService.ensureDefaultDepartmentsAndRoutings();

    env.ML_SERVICE_URL = "http://127.0.0.1:59997";

    sampleJpegBuffer = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 40, g: 110, b: 170 } },
    })
      .jpeg()
      .toBuffer();

    const adminHash = await bcrypt.hash("AdminPass123", 10);
    const adminUser = await UserModel.create({
      name: "Phase9 Admin",
      email: "phase9.admin@civic.test",
      passwordHash: adminHash,
      role: ROLES.ADMIN,
    });
    await AdminAccountModel.create({ userId: adminUser._id, adminLevel: "super_admin" });

    const adminLogin = await request(app).post("/api/v1/auth/login").send({
      email: "phase9.admin@civic.test",
      password: "AdminPass123",
    });
    adminToken = adminLogin.body.data.accessToken;

    const deptsRes = await request(app)
      .get("/api/v1/admin/departments")
      .set("Authorization", `Bearer ${adminToken}`);
    roadsDeptId = deptsRes.body.data.find((d: { code: string }) => d.code === "ROADS_PWD")._id;
    sanitationDeptId = deptsRes.body.data.find((d: { code: string }) => d.code === "SANITATION_SWM")._id;

    const officerCreateRes = await request(app)
      .post("/api/v1/admin/officers")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Phase9 Officer",
        email: "phase9.officer@civic.test",
        password: "OfficerPass123",
        departmentId: roadsDeptId,
        designation: "Junior Engineer",
      });
    officerProfileId = officerCreateRes.body.data.officerProfile._id;

    const officerLogin = await request(app).post("/api/v1/auth/login").send({
      email: "phase9.officer@civic.test",
      password: "OfficerPass123",
    });
    officerToken = officerLogin.body.data.accessToken;

    const citizenReg = await request(app).post("/api/v1/auth/register").send({
      name: "Phase9 Citizen",
      email: "phase9.citizen@civic.test",
      password: "CitizenPass123",
    });
    citizenToken = citizenReg.body.data.accessToken;
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  it("rejects citizen and department officer access to all Phase 9 admin endpoints", async () => {
    const endpoints = [
      { method: "get" as const, path: "/api/v1/admin/officers" },
      { method: "get" as const, path: "/api/v1/admin/duplicates" },
      { method: "get" as const, path: "/api/v1/admin/audit-logs" },
      { method: "patch" as const, path: `/api/v1/admin/departments/${roadsDeptId}` },
      { method: "patch" as const, path: `/api/v1/admin/officers/${officerProfileId}` },
    ];

    for (const ep of endpoints) {
      const cRes = await request(app)[ep.method](ep.path).set("Authorization", `Bearer ${citizenToken}`);
      expect(cRes.status).toBe(403);

      const oRes = await request(app)[ep.method](ep.path).set("Authorization", `Bearer ${officerToken}`);
      expect(oRes.status).toBe(403);
    }
  });

  it("updates department metadata, SLA, and active flag and records an audit log", async () => {
    const res = await request(app)
      .patch(`/api/v1/admin/departments/${sanitationDeptId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        slaHours: 36,
        description: "Updated solid waste & sanitation wing",
        isActive: false,
      });

    expect(res.status).toBe(200);
    expect(res.body.data.slaHours).toBe(36);
    expect(res.body.data.isActive).toBe(false);

    // Re-enable department
    const reactivate = await request(app)
      .patch(`/api/v1/admin/departments/${sanitationDeptId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isActive: true });
    expect(reactivate.status).toBe(200);
    expect(reactivate.body.data.isActive).toBe(true);

    // Invalid department ID returns 400
    const badRes = await request(app)
      .patch("/api/v1/admin/departments/not-a-valid-id")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ slaHours: 24 });
    expect(badRes.status).toBe(400);
  });

  it("lists department officers and supports reassignment and account deactivation/reactivation", async () => {
    const listRes = await request(app)
      .get("/api/v1/admin/officers")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBeGreaterThanOrEqual(1);

    // Deactivate + reassign designation
    const patchRes = await request(app)
      .patch(`/api/v1/admin/officers/${officerProfileId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        designation: "Senior Engineer",
        isActive: false,
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.designation).toBe("Senior Engineer");
    expect(patchRes.body.data.userId.isActive).toBe(false);

    const blockedLogin = await request(app).post("/api/v1/auth/login").send({
      email: "phase9.officer@civic.test",
      password: "OfficerPass123",
    });
    expect(blockedLogin.status).toBe(401);

    // Reactivate officer
    const reactivateRes = await request(app)
      .patch(`/api/v1/admin/officers/${officerProfileId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        isActive: true,
        isAvailable: true,
      });
    expect(reactivateRes.status).toBe(200);
    expect(reactivateRes.body.data.userId.isActive).toBe(true);
  });

  it("detects near-identical complaints and allows admin confirm and dismiss without deleting citizen reports", async () => {
    const c1 = await request(app)
      .post("/api/v1/complaints")
      .set("Authorization", `Bearer ${citizenToken}`)
      .field("title", "Dangerous deep pothole on MG Road crossing")
      .field("description", "Huge waterlogged pothole on MG Road near Metro pillar 42 causing severe traffic jam")
      .field("latitude", "12.9716")
      .field("longitude", "77.5946")
      .field("address", "MG Road near Metro Pillar 42, Bengaluru")
      .attach("image", sampleJpegBuffer, { filename: "pothole1.jpg", contentType: "image/jpeg" });
    expect(c1.status).toBe(201);
    primaryComplaintId = c1.body.data.complaint._id;

    const c2 = await request(app)
      .post("/api/v1/complaints")
      .set("Authorization", `Bearer ${citizenToken}`)
      .field("title", "Dangerous deep pothole on MG Road crossing")
      .field("description", "Huge waterlogged pothole on MG Road near Metro pillar 42 causing severe traffic jam")
      .field("latitude", "12.97165")
      .field("longitude", "77.59465")
      .field("address", "MG Road near Metro Pillar 42, Bengaluru")
      .attach("image", sampleJpegBuffer, { filename: "pothole2.jpg", contentType: "image/jpeg" });
    expect(c2.status).toBe(201);
    secondComplaintId = c2.body.data.complaint._id;

    const dupList = await request(app)
      .get("/api/v1/admin/duplicates")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(dupList.status).toBe(200);
    expect(dupList.body.data.length).toBeGreaterThanOrEqual(1);
    duplicateGroupId = dupList.body.data[0]._id;

    // Confirm duplicate group
    const confirmRes = await request(app)
      .patch(`/api/v1/admin/duplicates/${duplicateGroupId}/review`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ decision: "confirm", notes: "Verified same MG Road intersection." });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.status).toBe("Confirmed");

    // Verify both complaints remain preserved in DB and second is linked
    const secondAfterConfirm = await ComplaintModel.findById(secondComplaintId);
    expect(secondAfterConfirm).not.toBeNull();
    expect(secondAfterConfirm?.isDuplicateLinked).toBe(true);
    expect(String(secondAfterConfirm?.linkedParentComplaintId)).toBe(primaryComplaintId);

    // Dismiss duplicate group -> unlinks without deleting either complaint
    const dismissRes = await request(app)
      .patch(`/api/v1/admin/duplicates/${duplicateGroupId}/review`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ decision: "dismiss", notes: "Distinct lane issue after inspection." });
    expect(dismissRes.status).toBe(200);
    expect(dismissRes.body.data.status).toBe("Dismissed");

    const secondAfterDismiss = await ComplaintModel.findById(secondComplaintId);
    expect(secondAfterDismiss).not.toBeNull();
    expect(secondAfterDismiss?.isDuplicateLinked).toBe(false);
    expect(secondAfterDismiss?.linkedParentComplaintId).toBeNull();
  });

  it("supports complaint sorting and completion proof verification error checks", async () => {
    const ascRes = await request(app)
      .get("/api/v1/admin/complaints?sortBy=createdAt&sortOrder=asc&limit=10")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(ascRes.status).toBe(200);
    expect(ascRes.body.data.length).toBeGreaterThanOrEqual(2);
    const firstDate = new Date(ascRes.body.data[0].createdAt).getTime();
    const secondDate = new Date(ascRes.body.data[1].createdAt).getTime();
    expect(firstDate).toBeLessThanOrEqual(secondDate);

    // Invalid proof ID check
    const badProofRes = await request(app)
      .patch("/api/v1/admin/completion-proofs/bad-proof-id/verify")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ decision: "approve" });
    expect(badProofRes.status).toBe(400);
  });

  it("lists and filters audit logs created during admin governance operations", async () => {
    const allLogs = await request(app)
      .get("/api/v1/admin/audit-logs?limit=50")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(allLogs.status).toBe(200);
    expect(allLogs.body.data.length).toBeGreaterThanOrEqual(5);

    const dupLogs = await request(app)
      .get("/api/v1/admin/audit-logs?resourceType=DuplicateComplaintGroup")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(dupLogs.status).toBe(200);
    const actions = dupLogs.body.data.map((item: { action: string }) => item.action);
    expect(actions).toContain("DUPLICATE_GROUP_CONFIRMED");
    expect(actions).toContain("DUPLICATE_GROUP_DISMISSED");
  });
});
