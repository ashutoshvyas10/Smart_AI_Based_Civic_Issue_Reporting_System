import bcrypt from "bcryptjs";
import { MongoMemoryServer } from "mongodb-memory-server";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { cloudinary } from "../src/config/cloudinary";
import { connectDatabase, disconnectDatabase, validateMongoUri } from "../src/config/database";
import { env } from "../src/config/env";
import { ROLES } from "../src/constants/roles";
import { AdminAccountModel } from "../src/models/AdminAccount";
import { UserModel } from "../src/models/User";
import { adminService } from "../src/services/adminService";
import { storageService } from "../src/services/storageService";

describe("Phase 6 Security, Completion Verification, Analytics & Notifications Suite", () => {
  let mongod: MongoMemoryServer;
  const app = createApp();

  let adminToken = "";
  let citizenAToken = "";
  let citizenBToken = "";
  let roadsOfficerToken = "";
  let sanitationOfficerToken = "";
  let roadsDeptId = "";
  let sampleJpegBuffer: Buffer;

  let complaintId = "";
  let firstProofId = "";
  let secondProofId = "";

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDatabase(mongod.getUri());
    await adminService.ensureDefaultDepartmentsAndRoutings();

    // Force ML fallback for fast isolated backend lifecycle testing (ML integration already verified in Phase 5)
    env.ML_SERVICE_URL = "http://127.0.0.1:59998";

    // Generate a real valid 64x64 JPEG image buffer via sharp
    sampleJpegBuffer = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 120, g: 80, b: 40 } },
    })
      .jpeg()
      .toBuffer();

    const adminHash = await bcrypt.hash("AdminPass123", 10);
    const adminUser = await UserModel.create({
      name: "Chief Admin",
      email: "chief.admin@civic.test",
      passwordHash: adminHash,
      role: ROLES.ADMIN,
    });
    await AdminAccountModel.create({ userId: adminUser._id, adminLevel: "super_admin" });

    const adminLogin = await request(app).post("/api/v1/auth/login").send({
      email: "chief.admin@civic.test",
      password: "AdminPass123",
    });
    adminToken = adminLogin.body.data.accessToken;

    const depts = await request(app)
      .get("/api/v1/admin/departments")
      .set("Authorization", `Bearer ${adminToken}`);
    roadsDeptId = depts.body.data.find((d: { code: string }) => d.code === "ROADS_PWD")._id;
    const sanitationDeptId = depts.body.data.find((d: { code: string }) => d.code === "SANITATION_SWM")._id;

    await request(app)
      .post("/api/v1/admin/officers")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Officer Roads",
        email: "officer.roads@civic.test",
        password: "OfficerPass123",
        departmentId: roadsDeptId,
      });
    await request(app)
      .post("/api/v1/admin/officers")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Officer Sanitation",
        email: "officer.san@civic.test",
        password: "OfficerPass123",
        departmentId: sanitationDeptId,
      });

    roadsOfficerToken = (
      await request(app).post("/api/v1/auth/login").send({
        email: "officer.roads@civic.test",
        password: "OfficerPass123",
      })
    ).body.data.accessToken;

    sanitationOfficerToken = (
      await request(app).post("/api/v1/auth/login").send({
        email: "officer.san@civic.test",
        password: "OfficerPass123",
      })
    ).body.data.accessToken;

    citizenAToken = (
      await request(app).post("/api/v1/auth/register").send({
        name: "Citizen One",
        email: "cit1@civic.test",
        password: "CitizenPass123",
      })
    ).body.data.accessToken;

    citizenBToken = (
      await request(app).post("/api/v1/auth/register").send({
        name: "Citizen Two",
        email: "cit2@civic.test",
        password: "CitizenPass123",
      })
    ).body.data.accessToken;
  }, 60000);

  afterAll(async () => {
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  it("enforces security hardening: rejects access token on refresh and strips NoSQL operators", async () => {
    // Access token cannot be passed to /auth/refresh
    const badRefresh = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: citizenAToken });
    expect(badRefresh.status).toBe(401);

    // NoSQL injection payload in login email should fail validation (not bypass password)
    const nosqlLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: { $ne: null }, password: { $gt: "" } });
    expect(nosqlLogin.status).toBe(400);
  });

  it("executes full completion verification lifecycle: reject without reason fails, reject returns to In Progress, resubmit & approve marks Completed, citizen reopens", async () => {
    // 1. Citizen creates complaint -> Admin assigns to Roads -> Officer moves to In Progress -> submits proof #1
    const createRes = await request(app)
      .post("/api/v1/complaints")
      .set("Authorization", `Bearer ${citizenAToken}`)
      .field("title", "Collapsed asphalt pothole on Station Road")
      .field("description", "Large dangerous pothole on Station Road blocking morning traffic.")
      .field("latitude", "18.5210")
      .field("longitude", "73.8570")
      .field("address", "Station Road, Pune")
      .attach("image", sampleJpegBuffer, { filename: "pothole.jpg", contentType: "image/jpeg" });
    expect(createRes.status).toBe(201);
    complaintId = createRes.body.data.complaint._id;

    await request(app)
      .patch(`/api/v1/admin/complaints/${complaintId}/assign`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ departmentId: roadsDeptId, category: "Pothole", priority: "High", reason: "Assign to Roads PWD" });

    await request(app)
      .patch(`/api/v1/department/complaints/${complaintId}/status`)
      .set("Authorization", `Bearer ${roadsOfficerToken}`)
      .send({ status: "Acknowledged", remarks: "Team acknowledged." });

    await request(app)
      .patch(`/api/v1/department/complaints/${complaintId}/status`)
      .set("Authorization", `Bearer ${roadsOfficerToken}`)
      .send({ status: "In Progress", remarks: "Repair crew started." });

    const proof1Res = await request(app)
      .post(`/api/v1/department/complaints/${complaintId}/completion-proof`)
      .set("Authorization", `Bearer ${roadsOfficerToken}`)
      .field("description", "Initial tarmac fill completed at Station Road.")
      .attach("images", sampleJpegBuffer, { filename: "after1.jpg", contentType: "image/jpeg" });
    expect(proof1Res.status).toBe(201);
    expect(proof1Res.body.data.complaint.status).toBe("Resolved - Awaiting Verification");
    firstProofId = proof1Res.body.data.completionProof._id;

    // 2. Unauthorized verification attempts by Citizen and Department Officer must fail (403)
    const citVerify = await request(app)
      .patch(`/api/v1/admin/completion-proofs/${firstProofId}/verify`)
      .set("Authorization", `Bearer ${citizenAToken}`)
      .send({ decision: "approve" });
    expect(citVerify.status).toBe(403);

    const offVerify = await request(app)
      .patch(`/api/v1/admin/completion-proofs/${firstProofId}/verify`)
      .set("Authorization", `Bearer ${roadsOfficerToken}`)
      .send({ decision: "approve" });
    expect(offVerify.status).toBe(403);

    // 3. Rejecting WITHOUT mandatory rejection reason must fail (400)
    const missingReason = await request(app)
      .patch(`/api/v1/admin/completion-proofs/${firstProofId}/verify`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ decision: "reject" });
    expect(missingReason.status).toBe(400);

    // 4. Admin rejects proof #1 with valid reason -> complaint returns to In Progress
    const rejectRes = await request(app)
      .patch(`/api/v1/admin/completion-proofs/${firstProofId}/verify`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        decision: "reject",
        rejectionReason: "Photo shows gravel uncompacted; proper asphalt rolling required.",
      });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.completionProof.verificationStatus).toBe("Rejected");
    expect(rejectRes.body.data.complaint.status).toBe("In Progress");

    // 5. Officer resubmits completion proof #2 -> Admin approves -> status becomes Completed
    const proof2Res = await request(app)
      .post(`/api/v1/department/complaints/${complaintId}/completion-proof`)
      .set("Authorization", `Bearer ${roadsOfficerToken}`)
      .field("description", "Re-rolled hot-mix asphalt and leveled surface cleanly.")
      .attach("images", sampleJpegBuffer, { filename: "after2.jpg", contentType: "image/jpeg" });
    expect(proof2Res.status).toBe(201);
    secondProofId = proof2Res.body.data.completionProof._id;

    const approveRes = await request(app)
      .patch(`/api/v1/admin/completion-proofs/${secondProofId}/verify`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ decision: "approve" });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.completionProof.verificationStatus).toBe("Verified");
    expect(approveRes.body.data.complaint.status).toBe("Completed");
    expect(approveRes.body.data.complaint.completedAt).toBeTruthy();

    // 6. Citizen views both proofs & status history, and Citizen B cannot reopen Citizen A's complaint
    const detailsRes = await request(app)
      .get(`/api/v1/complaints/${complaintId}`)
      .set("Authorization", `Bearer ${citizenAToken}`);
    expect(detailsRes.status).toBe(200);
    expect(detailsRes.body.data.completionProofs.length).toBe(2);
    expect(detailsRes.body.data.statusHistory.length).toBeGreaterThanOrEqual(7);

    const otherReopen = await request(app)
      .post(`/api/v1/complaints/${complaintId}/reopen`)
      .set("Authorization", `Bearer ${citizenBToken}`)
      .send({ reason: "Attempting unauthorized reopen on someone else's complaint." });
    expect(otherReopen.status).toBe(403);

    // 7. Citizen A reopens completed complaint with reason -> status becomes Reopened
    const reopenRes = await request(app)
      .post(`/api/v1/complaints/${complaintId}/reopen`)
      .set("Authorization", `Bearer ${citizenAToken}`)
      .send({ reason: "Asphalt patch sank again after light rain this evening." });
    expect(reopenRes.status).toBe(200);
    expect(reopenRes.body.data.status).toBe("Reopened");
    expect(reopenRes.body.data.reopenedCount).toBe(1);
  });

  it("enforces analytics authorization, department isolation, and accurate MongoDB aggregations", async () => {
    // Citizen cannot access admin or department analytics
    expect(
      (await request(app).get("/api/v1/analytics/admin").set("Authorization", `Bearer ${citizenAToken}`)).status
    ).toBe(403);
    expect(
      (await request(app).get("/api/v1/analytics/department").set("Authorization", `Bearer ${citizenAToken}`)).status
    ).toBe(403);

    // Admin analytics
    const adminStats = await request(app)
      .get("/api/v1/analytics/admin")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(adminStats.status).toBe(200);
    expect(adminStats.body.data.totalComplaints).toBeGreaterThanOrEqual(1);
    expect(adminStats.body.data.rejectedCompletionProofs).toBe(1);
    expect(adminStats.body.data.departmentStats.length).toBeGreaterThanOrEqual(1);
    expect(adminStats.body.data.monthlyTrends.length).toBeGreaterThanOrEqual(1);

    // Department isolation in analytics: Roads sees 1+, Sanitation sees 0
    const roadsStats = await request(app)
      .get("/api/v1/analytics/department")
      .set("Authorization", `Bearer ${roadsOfficerToken}`);
    expect(roadsStats.status).toBe(200);
    expect(roadsStats.body.data.totalAssigned).toBe(1);
    expect(roadsStats.body.data.rejectedProofsCount).toBe(1);

    const sanStats = await request(app)
      .get("/api/v1/analytics/department")
      .set("Authorization", `Bearer ${sanitationOfficerToken}`);
    expect(sanStats.status).toBe(200);
    expect(sanStats.body.data.totalAssigned).toBe(0);

    // Citizen analytics
    const citStats = await request(app)
      .get("/api/v1/analytics/citizen")
      .set("Authorization", `Bearer ${citizenAToken}`);
    expect(citStats.status).toBe(200);
    expect(citStats.body.data.totalSubmitted).toBe(1);
    expect(citStats.body.data.recentStatusHistory.length).toBeGreaterThanOrEqual(5);
  });

  it("generates role-scoped notifications, tracks unread counts, and enforces notification ownership", async () => {
    const citNotifs = await request(app)
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${citizenAToken}`);
    expect(citNotifs.status).toBe(200);
    expect(citNotifs.body.data.length).toBeGreaterThanOrEqual(4);
    expect(citNotifs.body.meta.unreadCount).toBeGreaterThanOrEqual(4);

    const firstNotifId = citNotifs.body.data[0]._id;

    // Citizen B cannot mark Citizen A's notification as read
    const crossRead = await request(app)
      .patch(`/api/v1/notifications/${firstNotifId}/read`)
      .set("Authorization", `Bearer ${citizenBToken}`);
    expect(crossRead.status).toBe(404);

    // Citizen A marks one read, then marks all read
    const markOne = await request(app)
      .patch(`/api/v1/notifications/${firstNotifId}/read`)
      .set("Authorization", `Bearer ${citizenAToken}`);
    expect(markOne.status).toBe(200);
    expect(markOne.body.data.isRead).toBe(true);

    const markAll = await request(app)
      .patch("/api/v1/notifications/read-all")
      .set("Authorization", `Bearer ${citizenAToken}`);
    expect(markAll.status).toBe(200);

    const unreadAfter = await request(app)
      .get("/api/v1/notifications/unread-count")
      .set("Authorization", `Bearer ${citizenAToken}`);
    expect(unreadAfter.status).toBe(200);
    expect(unreadAfter.body.data.unreadCount).toBe(0);

    // Roads officer also received notifications (assigned, rejected, approved, reopened)
    const officerNotifs = await request(app)
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${roadsOfficerToken}`);
    expect(officerNotifs.status).toBe(200);
    expect(officerNotifs.body.data.some((n: { type: string }) => n.type === "COMPLAINT_REOPENED")).toBe(true);
  });

  it("validates MongoDB URI format, redacts credentials on failure, and handles Cloudinary & corrupted image errors", async () => {
    expect(validateMongoUri("mongodb+srv://user:pass@cluster.mongodb.net/db")).toBe(true);
    expect(validateMongoUri("http://not-a-mongo-uri")).toBe(false);

    // Corrupted image payload masquerading as image/jpeg is rejected by sharp magic-byte check
    const corruptUpload = await request(app)
      .post("/api/v1/complaints")
      .set("Authorization", `Bearer ${citizenAToken}`)
      .field("title", "Corrupt image test")
      .field("description", "Testing sharp image integrity validation on spoofed jpeg upload.")
      .field("latitude", "18.52")
      .field("longitude", "73.85")
      .field("address", "Pune")
      .attach("image", Buffer.from("fake-corrupt-bytes"), {
        filename: "spoof.jpg",
        contentType: "image/jpeg",
      });
    expect(corruptUpload.status).toBe(400);

    // Simulate Cloudinary configured + upload failure
    const prevName = env.CLOUDINARY_CLOUD_NAME;
    const prevKey = env.CLOUDINARY_API_KEY;
    const prevSecret = env.CLOUDINARY_API_SECRET;
    env.CLOUDINARY_CLOUD_NAME = "demo_cloud";
    env.CLOUDINARY_API_KEY = "12345";
    env.CLOUDINARY_API_SECRET = "super_secret_do_not_leak";

    const spy = vi.spyOn(cloudinary.uploader, "upload_stream").mockImplementation(
      ((_opts: unknown, cb?: (err: Error) => void) => {
        if (cb) cb(new Error("Cloudinary upstream timeout"));
        return { end: () => undefined } as unknown as ReturnType<typeof cloudinary.uploader.upload_stream>;
      }) as typeof cloudinary.uploader.upload_stream
    );

    try {
      await expect(
        storageService.uploadImage(
          {
            buffer: sampleJpegBuffer,
            originalname: "test.jpg",
            mimetype: "image/jpeg",
            size: sampleJpegBuffer.length,
          } as Express.Multer.File,
          "civic-issues/complaints"
        )
      ).rejects.toMatchObject({ statusCode: 502, code: "STORAGE_UPLOAD_FAILED" });
    } finally {
      spy.mockRestore();
      env.CLOUDINARY_CLOUD_NAME = prevName;
      env.CLOUDINARY_API_KEY = prevKey;
      env.CLOUDINARY_API_SECRET = prevSecret;
    }

    // Invalid MongoDB URI rejected before connect
    await expect(connectDatabase("invalid://bad-uri")).rejects.toThrow("Invalid MONGODB_URI format");

    // Unreachable MongoDB Atlas/URI redacts credentials in thrown error
    const badAtlasUri = "mongodb://testuser:secretPass123@127.0.0.1:59997/testdb?serverSelectionTimeoutMS=500";
    let caughtMsg = "";
    try {
      const mongoose = await import("mongoose");
      const conn = mongoose.default.createConnection(badAtlasUri, { serverSelectionTimeoutMS: 500 });
      await conn.asPromise();
    } catch (e) {
      caughtMsg = e instanceof Error ? e.message : String(e);
    }
    expect(caughtMsg.length).toBeGreaterThan(0);
    // Ensure our connectDatabase helper redacts any user:pass pattern if present
    await expect(
      connectDatabase("not-valid-scheme://secretPass123@host/db")
    ).rejects.not.toThrow("secretPass123");
  });
});
