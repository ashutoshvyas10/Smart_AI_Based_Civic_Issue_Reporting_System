import fs from "fs";
import path from "path";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { connectDatabase, disconnectDatabase } from "../src/config/database";
import { validateProductionConfig } from "../src/config/env";
import { ComplaintModel } from "../src/models/Complaint";
import { syncAllDatabaseIndexes } from "../src/utils/syncIndexes";

const ROOT_DIR = path.resolve(__dirname, "../..");

describe("Phase 12 Deployment Configuration, Production Env Guards, Index Sync & Container Validation", () => {
  let mongod: MongoMemoryServer;
  const app = createApp();

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDatabase(mongod.getUri());
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  it("rejects placeholder or weak JWT secrets and template Mongo URIs in production mode", () => {
    expect(() =>
      validateProductionConfig({
        NODE_ENV: "production",
        PORT: 5000,
        MONGODB_URI: "mongodb+srv://<username>:<password>@cluster.mongodb.net/db",
        JWT_ACCESS_SECRET: "dev_access_secret_replace_in_production_32chars",
        JWT_REFRESH_SECRET: "dev_refresh_secret_replace_in_production_32chars",
        JWT_ACCESS_EXPIRES_IN: "15m",
        JWT_REFRESH_EXPIRES_IN: "7d",
        CORS_ORIGIN: "https://civicpulse.example.com",
        COOKIE_DOMAIN: "civicpulse.example.com",
        CLOUDINARY_CLOUD_NAME: "",
        CLOUDINARY_API_KEY: "",
        CLOUDINARY_API_SECRET: "",
        MAX_IMAGE_UPLOAD_MB: 5,
        ML_SERVICE_URL: "http://ml-service:8000",
        ML_SERVICE_TIMEOUT_MS: 15000,
        DUPLICATE_GEO_RADIUS_METERS: 150,
        DUPLICATE_TIME_WINDOW_HOURS: 72,
        DUPLICATE_SIMILARITY_THRESHOLD: 0.55,
      })
    ).toThrow(/Invalid production configuration/i);

    expect(() =>
      validateProductionConfig({
        NODE_ENV: "production",
        PORT: 5000,
        MONGODB_URI: "mongodb+srv://produser:prodpass@cluster.mongodb.net/civic_issue_platform",
        JWT_ACCESS_SECRET: "a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0",
        JWT_REFRESH_SECRET: "f0e1d2c3b4a5968778695a4b3c2d1e0ffedcba9876543210fedcba9876543210",
        JWT_ACCESS_EXPIRES_IN: "15m",
        JWT_REFRESH_EXPIRES_IN: "7d",
        CORS_ORIGIN: "https://civicpulse.example.com",
        COOKIE_DOMAIN: "civicpulse.example.com",
        CLOUDINARY_CLOUD_NAME: "",
        CLOUDINARY_API_KEY: "",
        CLOUDINARY_API_SECRET: "",
        MAX_IMAGE_UPLOAD_MB: 5,
        ML_SERVICE_URL: "http://ml-service:8000",
        ML_SERVICE_TIMEOUT_MS: 15000,
        DUPLICATE_GEO_RADIUS_METERS: 150,
        DUPLICATE_TIME_WINDOW_HOURS: 72,
        DUPLICATE_SIMILARITY_THRESHOLD: 0.55,
      })
    ).not.toThrow();
  });

  it("synchronizes all MongoDB collection indexes and reports storage provider in health endpoint", async () => {
    await syncAllDatabaseIndexes();
    const indexes = await ComplaintModel.collection.indexes();
    expect(indexes.some((idx) => idx.key.location === "2dsphere")).toBe(true);

    const healthRes = await request(app).get("/api/v1/health");
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.services.mongodb).toBe("connected");
    expect(["local", "cloudinary"]).toContain(healthRes.body.services.storage);
  });

  it("validates Dockerfiles, docker-compose manifests, cloud blueprints, and secret-free env templates", () => {
    const requiredFiles = [
      "backend/Dockerfile",
      "backend/.dockerignore",
      "frontend/Dockerfile",
      "frontend/.dockerignore",
      "ml-service/Dockerfile",
      "ml-service/.dockerignore",
      "docker-compose.yml",
      "docker-compose.atlas.yml",
      ".env.example",
      "backend/.env.example",
      "frontend/vercel.json",
      "render.yaml",
      "DEPLOYMENT.md",
      "README.md",
    ];

    for (const rel of requiredFiles) {
      const fullPath = path.join(ROOT_DIR, rel);
      expect(fs.existsSync(fullPath), `${rel} must exist`).toBe(true);
    }

    const compose = fs.readFileSync(path.join(ROOT_DIR, "docker-compose.yml"), "utf8");
    expect(compose).toContain("mongodb:");
    expect(compose).toContain("ml-service:");
    expect(compose).toContain("backend:");
    expect(compose).toContain("frontend:");
    expect(compose).toContain("http://ml-service:8000");
    expect(compose).toContain("${JWT_ACCESS_SECRET:?Set JWT_ACCESS_SECRET in .env}");
    expect(compose).toContain("${JWT_REFRESH_SECRET:?Set JWT_REFRESH_SECRET in .env}");

    const backendDockerfile = fs.readFileSync(path.join(ROOT_DIR, "backend/Dockerfile"), "utf8");
    expect(backendDockerfile).toContain("USER node");
    expect(backendDockerfile).toContain("HEALTHCHECK");
    expect(backendDockerfile).toContain("dist/main.js");

    const mlDockerfile = fs.readFileSync(path.join(ROOT_DIR, "ml-service/Dockerfile"), "utf8");
    expect(mlDockerfile).toContain("COPY artifacts ./artifacts");
    expect(mlDockerfile).toContain("USER appuser");
    expect(mlDockerfile).toContain("HEALTHCHECK");

    const frontendDockerfile = fs.readFileSync(path.join(ROOT_DIR, "frontend/Dockerfile"), "utf8");
    expect(frontendDockerfile).toContain("NEXT_STANDALONE=true");
    expect(frontendDockerfile).toContain("USER node");
    expect(frontendDockerfile).toContain("HEALTHCHECK");
  });
});
