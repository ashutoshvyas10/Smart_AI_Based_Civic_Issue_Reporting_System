import { spawn } from "child_process";
import fs from "fs";
import { createRequire } from "module";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_DIR = path.resolve(__dirname, "..");
const ROOT_DIR = path.resolve(FRONTEND_DIR, "..");
const BACKEND_DIR = path.join(ROOT_DIR, "backend");
const ML_DIR = path.join(ROOT_DIR, "ml-service");

const requireFromBackend = createRequire(path.join(BACKEND_DIR, "package.json"));
const { MongoMemoryServer } = requireFromBackend("mongodb-memory-server");
const mongoose = requireFromBackend("mongoose");
const bcrypt = requireFromBackend("bcryptjs");

const ML_PYTHON = path.join(ML_DIR, ".venv", "Scripts", "python.exe");
const NEXT_BIN = path.join(FRONTEND_DIR, "node_modules", "next", "dist", "bin", "next");

let mongod = null;
const childProcesses = [];

async function waitForHttp(url, timeoutMs = 60_000, predicate = (res) => res.ok) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (await predicate(res)) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function cleanup() {
  for (const proc of childProcesses) {
    try {
      if (proc && !proc.killed) proc.kill("SIGTERM");
    } catch {
      // ignore
    }
  }
  if (mongod) {
    try {
      await mongod.stop();
    } catch {
      // ignore
    }
    mongod = null;
  }
}

process.on("SIGINT", async () => {
  await cleanup();
  process.exit(0);
});
process.on("SIGTERM", async () => {
  await cleanup();
  process.exit(0);
});

async function main() {
  if (!fs.existsSync(ML_PYTHON)) {
    throw new Error(`ML Python executable not found at ${ML_PYTHON}`);
  }
  if (!fs.existsSync(path.join(BACKEND_DIR, "dist", "main.js"))) {
    throw new Error("Backend dist/main.js not found. Run backend build before E2E tests.");
  }
  if (!fs.existsSync(path.join(FRONTEND_DIR, ".next"))) {
    throw new Error("Frontend .next build not found. Run frontend build before E2E tests.");
  }

  // 1. Start real MongoDB instance via mongodb-memory-server (reuse cached binary if present)
  const mongoCacheDir = path.join(BACKEND_DIR, "node_modules", ".cache", "mongodb-memory-server");
  const cachedMongod = path.join(mongoCacheDir, "mongod-x64-win32-7.0.24.exe");
  mongod = await MongoMemoryServer.create({
    binary: fs.existsSync(cachedMongod)
      ? { systemBinary: cachedMongod }
      : { downloadDir: mongoCacheDir },
  });
  const mongoUri = mongod.getUri();
  console.log(`[E2E] MongoDB started at ${mongoUri}`);

  // 2. Start real FastAPI ML Service (loads real MobileNetV2 + TF-IDF models)
  const mlProc = spawn(
    ML_PYTHON,
    ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000"],
    { cwd: ML_DIR, stdio: "inherit" }
  );
  childProcesses.push(mlProc);

  await waitForHttp("http://127.0.0.1:8000/api/v1/health", 60_000, async (res) => {
    if (!res.ok) return false;
    const body = await res.json();
    return Boolean(body.image_model_loaded && body.text_models_loaded);
  });
  console.log("[E2E] FastAPI ML Service healthy on :8000");

  // 3. Start real Node.js + Express Backend connected to MongoDB & FastAPI
  const backendProc = spawn(process.execPath, ["dist/main.js"], {
    cwd: BACKEND_DIR,
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "development",
      PORT: "5000",
      MONGODB_URI: mongoUri,
      ML_SERVICE_URL: "http://127.0.0.1:8000",
      CORS_ORIGIN: "http://localhost:3000,http://127.0.0.1:3000",
    },
  });
  childProcesses.push(backendProc);

  await waitForHttp("http://localhost:5000/api/v1/health", 30_000, (res) => res.ok);
  console.log("[E2E] Node.js Backend healthy on :5000");

  // 4. Seed Admin account directly in MongoDB (public admin registration is disallowed)
  await mongoose.connect(mongoUri);
  const db = mongoose.connection.db;
  const existingAdmin = await db.collection("users").findOne({ email: "e2e.admin@civic.test" });
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash("AdminPass123!", 12);
    const now = new Date();
    const userRes = await db.collection("users").insertOne({
      name: "E2E Commissioner",
      email: "e2e.admin@civic.test",
      passwordHash,
      role: "admin",
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
    await db.collection("admin_accounts").insertOne({
      userId: userRes.insertedId,
      adminLevel: "super_admin",
      createdAt: now,
      updatedAt: now,
    });
  }
  await mongoose.disconnect();

  // Login as Admin via real API to seed department officers
  const loginRes = await fetch("http://localhost:5000/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "e2e.admin@civic.test", password: "AdminPass123!" }),
  });
  const loginJson = await loginRes.json();
  const adminToken = loginJson.data.accessToken;

  const deptRes = await fetch("http://localhost:5000/api/v1/admin/departments", {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const deptJson = await deptRes.json();
  const roadsDept = deptJson.data.find((d) => d.code === "ROADS_PWD");
  const sanitationDept = deptJson.data.find((d) => d.code === "SANITATION_SWM");

  await fetch("http://localhost:5000/api/v1/admin/officers", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      name: "E2E Roads Officer",
      email: "e2e.roads@civic.test",
      password: "OfficerPass123!",
      departmentId: roadsDept._id,
      designation: "Executive Engineer",
    }),
  });

  await fetch("http://localhost:5000/api/v1/admin/officers", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      name: "E2E Sanitation Officer",
      email: "e2e.sanitation@civic.test",
      password: "OfficerPass123!",
      departmentId: sanitationDept._id,
      designation: "Sanitation Inspector",
    }),
  });
  console.log("[E2E] Seeded Admin & Department Officers");

  // 5. Start Next.js production server on :3000
  const frontendProc = spawn(process.execPath, [NEXT_BIN, "start", "-p", "3000"], {
    cwd: FRONTEND_DIR,
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "production",
    },
  });
  childProcesses.push(frontendProc);

  await waitForHttp("http://localhost:3000/login", 30_000, (res) => res.ok);
  console.log("[E2E] Next.js Frontend ready on :3000");

  // Keep process alive until Playwright terminates webServer
  await new Promise(() => {});
}

main().catch(async (err) => {
  console.error("[E2E] Stack startup error:", err);
  await cleanup();
  process.exit(1);
});
