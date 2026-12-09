import bcrypt from "bcryptjs";
import { MongoMemoryServer } from "mongodb-memory-server";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app";
import { cloudinary } from "../src/config/cloudinary";
import { connectDatabase, disconnectDatabase } from "../src/config/database";
import { env } from "../src/config/env";
import { ROLES } from "../src/constants/roles";
import { AdminAccountModel } from "../src/models/AdminAccount";
import { ComplaintModel } from "../src/models/Complaint";
import { NotificationModel } from "../src/models/Notification";
import { UserModel } from "../src/models/User";
import { adminService } from "../src/services/adminService";
import { storageService } from "../src/services/storageService";

describe("Phase 10 Admin Map Query, Notification Center, Citizen Management & Storage Hardening", () => {
  let mongod: MongoMemoryServer;
  const app = createApp();

  let adminToken = "";
  let officerToken = "";
  let citizenAToken = "";
  let citizenARefresh = "";
  let citizenAId = "";
  let citizenBToken = "";
  let citizenBId = "";
  let roadsDeptId = "";
  let sampleJpegBuffer: Buffer;
  let citizenAComplaintId = "";

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDatabase(mongod.getUri());
    await adminService.ensureDefaultDepartmentsAndRoutings();

    env.ML_SERVICE_URL = "http://127.0.0.1:59996";

    sampleJpegBuffer = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 70, g: 130, b: 180 } },
    })
      .jpeg()
      .toBuffer();

    const adminHash = await bcrypt.hash("AdminPass123", 10);
    const adminUser = await UserModel.create({
      name: "Phase10 Admin",
      email: "phase10.admin@civic.test",
      passwordHash: adminHash,
      role: ROLES.ADMIN,
    });
    await AdminAccountModel.create({ userId: adminUser._id, adminLevel: "super_admin" });

    const adminLogin = await request(app).post("/api/v1/auth/login").send({
      email: "phase10.admin@civic.test",
      password: "AdminPass123",
    });
    adminToken = adminLogin.body.data.accessToken;

    const deptsRes = await request(app)
      .get("/api/v1/admin/departments")
      .set("Authorization", `Bearer ${adminToken}`);
    roadsDeptId = deptsRes.body.data.find((d: { code: string }) => d.code === "ROADS_PWD")._id;

    await request(app)
      .post("/api/v1/admin/officers")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Phase10 Officer",
        email: "phase10.officer@civic.test",
        password: "OfficerPass123",
        departmentId: roadsDeptId,
      });

    const offLogin = await request(app).post("/api/v1/auth/login").send({
      email: "phase10.officer@civic.test",
      password: "OfficerPass123",
    });
    officerToken = offLogin.body.data.accessToken;

    const regA = await request(app).post("/api/v1/auth/register").send({
      name: "Asha Rao",
      email: "asha.phase10@civic.test",
      password: "CitizenPass123",
      ward: "Ward 42",
      city: "Bengaluru",
      address: "12 Indiranagar 100ft Rd",
    });
    citizenAToken = regA.body.data.accessToken;
    citizenARefresh = regA.body.data.refreshToken;
    citizenAId = regA.body.data.user.id;

    const regB = await request(app).post("/api/v1/auth/register").send({
      name: "Vikram Verma",
      email: "vikram.phase10@civic.test",
      password: "CitizenPass123",
      ward: "Ward 19",
      city: "Mysuru",
    });
    citizenBToken = regB.body.data.accessToken;
    citizenBId = regB.body.data.user.id;

    const cRes = await request(app)
      .post("/api/v1/complaints")
      .set("Authorization", `Bearer ${citizenAToken}`)
      .field("title", "Collapsed stormwater drain slab on 100ft Road")
      .field("description", "Broken drain cover near Indiranagar bus stop creating serious pedestrian risk")
      .field("latitude", "12.9784")
      .field("longitude", "77.6408")
      .field("address", "100ft Road, Indiranagar, Bengaluru")
      .attach("image", sampleJpegBuffer, { filename: "drain.jpg", contentType: "image/jpeg" });
    expect(cRes.status).toBe(201);
    citizenAComplaintId = cRes.body.data.complaint._id;

    // Assign complaint to Roads Dept so departmentId filter on admin map can be verified
    const assignRes = await request(app)
      .patch(`/api/v1/admin/complaints/${citizenAComplaintId}/assign`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        departmentId: roadsDeptId,
        category: "Pothole",
        priority: "High",
        reason: "Initial routing for Phase 10 map filter verification",
      });
    expect(assignRes.status).toBe(200);
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  it("supports admin map departmentId filtering and expanded map query limits", async () => {
    const res = await request(app)
      .get(`/api/v1/admin/complaints?departmentId=${roadsDeptId}&limit=200`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    expect(res.body.data[0].location.coordinates).toEqual([77.6408, 12.9784]);

    const invalidDept = await request(app)
      .get("/api/v1/admin/complaints?departmentId=bad-id")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(invalidDept.status).toBe(400);
  });

  it("filters notifications by type and date while enforcing strict recipient isolation", async () => {
    // Seed a notification specifically for citizen B
    const bNotif = await NotificationModel.create({
      recipientId: citizenBId,
      type: "STATUS_UPDATED",
      title: "Private update for Citizen B",
      message: "Your issue status changed.",
      isRead: false,
    });

    // Citizen A lists only their own notifications & filters by type
    const today = new Date().toISOString().slice(0, 10);
    const listA = await request(app)
      .get(`/api/v1/notifications?type=COMPLAINT_SUBMITTED&dateFrom=${today}&dateTo=${today}`)
      .set("Authorization", `Bearer ${citizenAToken}`);

    expect(listA.status).toBe(200);
    expect(listA.body.data.length).toBeGreaterThanOrEqual(1);
    const idsA = listA.body.data.map((n: { _id: string }) => n._id);
    expect(idsA).not.toContain(String(bNotif._id));

    // Citizen A attempts to mark Citizen B's notification as read -> 404 Not Found
    const crossRead = await request(app)
      .patch(`/api/v1/notifications/${String(bNotif._id)}/read`)
      .set("Authorization", `Bearer ${citizenAToken}`);
    expect(crossRead.status).toBe(404);

    // Citizen B can mark their own notification as read
    const ownRead = await request(app)
      .patch(`/api/v1/notifications/${String(bNotif._id)}/read`)
      .set("Authorization", `Bearer ${citizenBToken}`);
    expect(ownRead.status).toBe(200);
    expect(ownRead.body.data.isRead).toBe(true);
  });

  it("enforces admin-only access for citizen management endpoints", async () => {
    const endpoints = [
      { method: "get" as const, path: "/api/v1/admin/citizens" },
      { method: "get" as const, path: `/api/v1/admin/citizens/${citizenAId}` },
      { method: "patch" as const, path: `/api/v1/admin/citizens/${citizenAId}/status` },
    ];

    for (const ep of endpoints) {
      const citRes = await request(app)[ep.method](ep.path).set("Authorization", `Bearer ${citizenAToken}`);
      expect(citRes.status).toBe(403);

      const offRes = await request(app)[ep.method](ep.path).set("Authorization", `Bearer ${officerToken}`);
      expect(offRes.status).toBe(403);
    }
  });

  it("searches citizens by profile fields, deactivates/reactivates accounts, preserves complaints, and logs audits", async () => {
    // Search by ward stored in Citizen profile
    const searchRes = await request(app)
      .get("/api/v1/admin/citizens?search=Ward%2042")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.length).toBe(1);
    expect(searchRes.body.data[0].email).toBe("asha.phase10@civic.test");
    expect(searchRes.body.data[0].complaintsCount).toBe(1);
    expect(searchRes.body.data[0].passwordHash).toBeUndefined();
    expect(searchRes.body.data[0].refreshTokenHash).toBeUndefined();

    // Detail endpoint includes citizen complaint history
    const detailRes = await request(app)
      .get(`/api/v1/admin/citizens/${citizenAId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.complaints.length).toBe(1);

    // Deactivate Citizen A
    const deactivateRes = await request(app)
      .patch(`/api/v1/admin/citizens/${citizenAId}/status`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isActive: false, reason: "Repeated spam filing verification" });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.isActive).toBe(false);

    // Suspended citizen cannot refresh token or log in
    const refreshAttempt = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: citizenARefresh });
    expect(refreshAttempt.status).toBe(401);

    const loginAttempt = await request(app).post("/api/v1/auth/login").send({
      email: "asha.phase10@civic.test",
      password: "CitizenPass123",
    });
    expect(loginAttempt.status).toBe(401);

    // Citizen A's complaint record remains completely preserved
    const preservedComplaint = await ComplaintModel.findById(citizenAComplaintId);
    expect(preservedComplaint).not.toBeNull();

    // Reactivate Citizen A
    const reactivateRes = await request(app)
      .patch(`/api/v1/admin/citizens/${citizenAId}/status`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ isActive: true, reason: "Account cleared after verification" });
    expect(reactivateRes.status).toBe(200);
    expect(reactivateRes.body.data.isActive).toBe(true);

    // Verify audit logs generated
    const logsRes = await request(app)
      .get("/api/v1/admin/audit-logs?resourceType=User&limit=20")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(logsRes.status).toBe(200);
    const actions = logsRes.body.data.map((l: { action: string }) => l.action);
    expect(actions).toContain("CITIZEN_DEACTIVATED");
    expect(actions).toContain("CITIZEN_ACTIVATED");
  });

  it("hardens storage validation and redacts secrets when Cloudinary upload fails", async () => {
    const status = storageService.getStorageStatus();
    expect(["cloudinary", "local"]).toContain(status.provider);

    // Reject corrupted file bytes
    await expect(
      storageService.validateImageIntegrity({
        fieldname: "image",
        originalname: "fake.jpg",
        encoding: "7bit",
        mimetype: "image/jpeg",
        buffer: Buffer.from("not-a-valid-image"),
        size: 17,
      } as Express.Multer.File)
    ).rejects.toThrow(/corrupted|unsupported/i);

    // Simulate Cloudinary failure with secret-like string and ensure redaction
    const prevName = env.CLOUDINARY_CLOUD_NAME;
    const prevKey = env.CLOUDINARY_API_KEY;
    const prevSecret = env.CLOUDINARY_API_SECRET;
    env.CLOUDINARY_CLOUD_NAME = "demo-cloud";
    env.CLOUDINARY_API_KEY = "demo-key";
    env.CLOUDINARY_API_SECRET = "super-secret-value";

    const spy = vi.spyOn(cloudinary.uploader, "upload_stream").mockImplementation(((_opts, cb) => {
      const callback = typeof _opts === "function" ? _opts : cb;
      setImmediate(() => {
        callback?.(new Error("Auth failed api_secret=super-secret-value") as never, undefined);
      });
      return { end: () => undefined } as never;
    }) as typeof cloudinary.uploader.upload_stream);

    await expect(
      storageService.uploadImage(
        {
          fieldname: "image",
          originalname: "valid.jpg",
          encoding: "7bit",
          mimetype: "image/jpeg",
          buffer: sampleJpegBuffer,
          size: sampleJpegBuffer.length,
        } as Express.Multer.File,
        "civic-issues/complaints"
      )
    ).rejects.toThrow(/Image upload failed:.*\[REDACTED\]/);

    spy.mockRestore();
    env.CLOUDINARY_CLOUD_NAME = prevName;
    env.CLOUDINARY_API_KEY = prevKey;
    env.CLOUDINARY_API_SECRET = prevSecret;
  });
});
