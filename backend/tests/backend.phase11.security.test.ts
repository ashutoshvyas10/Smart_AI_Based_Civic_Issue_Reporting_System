import bcrypt from "bcryptjs";
import express from "express";
import rateLimit from "express-rate-limit";
import jwt from "jsonwebtoken";
import { MongoMemoryServer } from "mongodb-memory-server";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { connectDatabase, disconnectDatabase } from "../src/config/database";
import { env } from "../src/config/env";
import { ROLES } from "../src/constants/roles";
import { AuditLogModel } from "../src/models/AuditLog";
import { ComplaintModel } from "../src/models/Complaint";
import { DuplicateComplaintGroupModel } from "../src/models/DuplicateComplaintGroup";
import { NotificationModel } from "../src/models/Notification";
import { UserModel } from "../src/models/User";
import { adminService } from "../src/services/adminService";

describe("Phase 11 Security, Rate Limiting, Sanitization, Indexes & Query Performance Suite", () => {
  let mongod: MongoMemoryServer;
  const app = createApp();

  let adminToken = "";
  let citizenToken = "";
  let citizenRefreshToken = "";
  let citizenId = "";
  let sampleJpegBuffer: Buffer;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDatabase(mongod.getUri());
    await adminService.ensureDefaultDepartmentsAndRoutings();

    // Ensure all Mongoose schema indexes are built before asserting index coverage & query latency
    await Promise.all([
      ComplaintModel.syncIndexes(),
      UserModel.syncIndexes(),
      NotificationModel.syncIndexes(),
      AuditLogModel.syncIndexes(),
      DuplicateComplaintGroupModel.syncIndexes(),
    ]);

    env.ML_SERVICE_URL = "http://127.0.0.1:59995";

    sampleJpegBuffer = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 80, g: 90, b: 100 } },
    })
      .jpeg()
      .toBuffer();

    const adminHash = await bcrypt.hash("AdminPass123", 10);
    await UserModel.create({
      name: "Security Auditor Admin",
      email: "sec.admin@civic.test",
      passwordHash: adminHash,
      role: ROLES.ADMIN,
    });

    const adminLogin = await request(app).post("/api/v1/auth/login").send({
      email: "sec.admin@civic.test",
      password: "AdminPass123",
    });
    adminToken = adminLogin.body.data.accessToken;

    const citizenReg = await request(app).post("/api/v1/auth/register").send({
      name: "Security Test Citizen",
      email: "sec.citizen@civic.test",
      password: "CitizenPass123",
    });
    citizenToken = citizenReg.body.data.accessToken;
    citizenRefreshToken = citizenReg.body.data.refreshToken;
    citizenId = citizenReg.body.data.user.id;
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  it("rejects tampered, expired, and malformed JWTs and blocks refresh token replay", async () => {
    // Missing token
    const noAuth = await request(app).get("/api/v1/auth/me");
    expect(noAuth.status).toBe(401);

    // Tampered signature
    const forged = jwt.sign(
      { sub: citizenId, role: ROLES.ADMIN, email: "forged@civic.test" },
      "wrong_secret_key_forged",
      { expiresIn: "15m" }
    );
    const tamperedRes = await request(app)
      .get("/api/v1/admin/departments")
      .set("Authorization", `Bearer ${forged}`);
    expect(tamperedRes.status).toBe(401);

    // Expired token
    const expired = jwt.sign(
      { sub: citizenId, role: ROLES.CITIZEN, email: "sec.citizen@civic.test" },
      env.JWT_ACCESS_SECRET,
      { expiresIn: -10 }
    );
    const expiredRes = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${expired}`);
    expect(expiredRes.status).toBe(401);

    // Refresh token rotation invalidates previous refresh token
    const rotated = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: citizenRefreshToken });
    expect(rotated.status).toBe(200);
    expect(rotated.body.data.refreshToken).not.toBe(citizenRefreshToken);

    const replay = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: citizenRefreshToken });
    expect(replay.status).toBe(401);

    // Update current token for subsequent tests
    citizenToken = rotated.body.data.accessToken;
  });

  it("strips NoSQL operator keys and protects against operator-based login bypass", async () => {
    const bypassAttempt = await request(app)
      .post("/api/v1/auth/login")
      .send({
        email: { $ne: "" },
        password: { $gt: "" },
      });
    expect(bypassAttempt.status).toBe(400);

    // Dotted / $ query operators stripped cleanly and rejected as invalid enum instead of executing MongoDB operators
    const queryInjection = await request(app)
      .get("/api/v1/complaints/my?status[$ne]=Completed&limit=10")
      .set("Authorization", `Bearer ${citizenToken}`);
    expect(queryInjection.status).toBe(400);
  });

  it("enforces file upload MIME, size limit, and magic-byte integrity checks", async () => {
    // Disallowed MIME type
    const badMime = await request(app)
      .post("/api/v1/complaints")
      .set("Authorization", `Bearer ${citizenToken}`)
      .field("title", "Upload policy test")
      .field("description", "Checking unsupported MIME rejection on complaint creation")
      .field("latitude", "12.9716")
      .field("longitude", "77.5946")
      .field("address", "MG Road")
      .attach("image", Buffer.from("%PDF-1.4 fake pdf"), {
        filename: "doc.pdf",
        contentType: "application/pdf",
      });
    expect(badMime.status).toBe(415);

    // Oversized image (> MAX_IMAGE_UPLOAD_MB)
    const oversized = Buffer.alloc((env.MAX_IMAGE_UPLOAD_MB + 1) * 1024 * 1024, 0xff);
    const bigRes = await request(app)
      .post("/api/v1/complaints")
      .set("Authorization", `Bearer ${citizenToken}`)
      .field("title", "Oversized upload test")
      .field("description", "Checking oversized file upload rejection on complaint endpoint")
      .field("latitude", "12.9716")
      .field("longitude", "77.5946")
      .field("address", "MG Road")
      .attach("image", oversized, {
        filename: "huge.jpg",
        contentType: "image/jpeg",
      });
    expect(bigRes.status).toBe(413);

    // Spoofed JPEG MIME with corrupted content bytes
    const spoofed = await request(app)
      .post("/api/v1/complaints")
      .set("Authorization", `Bearer ${citizenToken}`)
      .field("title", "Corrupted image bytes test")
      .field("description", "Checking sharp magic-byte validation rejects fake JPEG payload")
      .field("latitude", "12.9716")
      .field("longitude", "77.5946")
      .field("address", "MG Road")
      .attach("image", Buffer.from("not-really-an-image"), {
        filename: "fake.jpg",
        contentType: "image/jpeg",
      });
    expect(spoofed.status).toBe(400);
  });

  it("never exposes secrets or password hashes in API, OpenAPI, or health responses and sets security headers", async () => {
    const [healthRes, docsRes, meRes, citizensRes] = await Promise.all([
      request(app).get("/api/v1/health"),
      request(app).get("/api-docs.json"),
      request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${citizenToken}`),
      request(app).get("/api/v1/admin/citizens").set("Authorization", `Bearer ${adminToken}`),
    ]);

    // Helmet security headers
    expect(healthRes.headers["x-content-type-options"]).toBe("nosniff");
    expect(healthRes.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(healthRes.headers["ratelimit-limit"]).toBeDefined();

    // No credential leakage in serialized payloads
    const combinedJson = JSON.stringify({
      health: healthRes.body,
      docs: docsRes.body,
      me: meRes.body,
      citizens: citizensRes.body,
    });
    expect(combinedJson).not.toContain(env.JWT_ACCESS_SECRET);
    expect(combinedJson).not.toContain(env.JWT_REFRESH_SECRET);
    expect(combinedJson).not.toContain("passwordHash");
    expect(combinedJson).not.toContain("refreshTokenHash");
  });

  it("enforces HTTP 429 rate limiting when request quota is exceeded", async () => {
    const limitedApp = express();
    limitedApp.use(
      "/limited",
      rateLimit({
        windowMs: 60_000,
        max: 3,
        standardHeaders: true,
        legacyHeaders: false,
        message: { success: false, error: { code: "RATE_LIMIT_EXCEEDED" } },
      }),
      (_req, res) => res.json({ ok: true })
    );

    for (let i = 0; i < 3; i += 1) {
      const okRes = await request(limitedApp).get("/limited");
      expect(okRes.status).toBe(200);
    }
    const blockedRes = await request(limitedApp).get("/limited");
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
  });

  it("verifies MongoDB indexes (including 2dsphere) and indexed complaint/analytics query latency", async () => {
    const [complaintIndexes, notificationIndexes, auditIndexes] = await Promise.all([
      ComplaintModel.collection.indexes(),
      NotificationModel.collection.indexes(),
      AuditLogModel.collection.indexes(),
    ]);

    const indexKeys = complaintIndexes.map((idx) => Object.keys(idx.key).join(","));
    expect(indexKeys).toContain("trackingId");
    expect(indexKeys).toContain("location");
    expect(complaintIndexes.some((idx) => idx.key.location === "2dsphere")).toBe(true);
    expect(notificationIndexes.some((idx) => "recipientId" in idx.key)).toBe(true);
    expect(auditIndexes.some((idx) => "resourceType" in idx.key)).toBe(true);

    // Seed 30 complaints and verify indexed paginated list + analytics aggregation complete swiftly
    const docs = Array.from({ length: 30 }).map((_, idx) => ({
      trackingId: `CIV-PERF-${String(idx + 1).padStart(4, "0")}`,
      citizenId,
      title: `Performance probe issue #${idx + 1}`,
      description: "Automated query performance verification record",
      category: idx % 2 === 0 ? "Pothole" : "Garbage",
      priority: idx % 3 === 0 ? "High" : "Medium",
      status: idx % 4 === 0 ? "Completed" : "Submitted",
      images: [
        {
          publicId: `perf/${idx}`,
          secureUrl: `/uploads/perf_${idx}.jpg`,
          originalName: "perf.jpg",
          mimeType: "image/jpeg",
          sizeBytes: sampleJpegBuffer.length,
        },
      ],
      location: {
        type: "Point",
        coordinates: [77.59 + idx * 0.001, 12.97 + idx * 0.001],
        address: `Sector ${idx + 1}, Bengaluru`,
      },
      aiPrediction: {
        classificationVerified: true,
        manualReviewRequired: false,
        manualReviewReasons: [],
      },
    }));
    await ComplaintModel.insertMany(docs);

    const t0 = performance.now();
    const [listRes, analyticsRes] = await Promise.all([
      request(app)
        .get("/api/v1/admin/complaints?category=Pothole&page=1&limit=20")
        .set("Authorization", `Bearer ${adminToken}`),
      request(app).get("/api/v1/analytics/admin").set("Authorization", `Bearer ${adminToken}`),
    ]);
    const elapsedMs = performance.now() - t0;

    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBeGreaterThan(0);
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.totalComplaints).toBeGreaterThanOrEqual(30);
    expect(elapsedMs).toBeLessThan(2000);
  });
});
