# Deployment & Operations Guide — CivicPulse AI

This document describes how to containerize, configure, verify, deploy, monitor, and roll back the **AI-Based Civic Issue Reporting and Management System (CivicPulse AI)**.

---

## 1. Architecture Services & Ports

| Service | Directory | Technology | Default Port | Health Endpoint |
|---|---|---|---|---|
| **Frontend** | `frontend/` | Next.js 14 (React + TypeScript + Tailwind) | `3000` | `GET /login` |
| **Backend API** | `backend/` | Node.js + Express + TypeScript + Mongoose | `5000` | `GET /api/v1/health` |
| **ML Inference API** | `ml-service/` | Python 3.12 + FastAPI + MobileNetV2 + Scikit-learn | `8000` | `GET /api/v1/health` |
| **Database** | External / Container | MongoDB 7+ / MongoDB Atlas | `27017` | `mongosh` ping |

---

## 2. Environment Variables Reference

Copy `.env.example` to `.env` before running locally or via Docker Compose. Never commit `.env` or production credentials.

### Backend (`backend/.env` or root `.env`)
- `NODE_ENV`: `development` | `test` | `production` (`production` enforces non-placeholder 32+ char distinct JWT secrets)
- `PORT`: Backend HTTP port (default `5000`)
- `MONGODB_URI`: MongoDB connection string (`mongodb+srv://...` for MongoDB Atlas)
- `JWT_ACCESS_SECRET`: Cryptographically random 64-char hex secret
- `JWT_REFRESH_SECRET`: Separate cryptographically random 64-char hex secret
- `JWT_ACCESS_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN`: e.g., `15m`, `7d`
- `CORS_ORIGIN`: Comma-separated allowed frontend origins (e.g. `https://civicpulse.vercel.app`)
- `COOKIE_DOMAIN`: Cookie domain matching deployment hostname
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`: Live Cloudinary account credentials (optional in local dev; local disk `/uploads` fallback is active when omitted)
- `MAX_IMAGE_UPLOAD_MB`: Upload size cap in MB (default `5`)
- `ML_SERVICE_URL`: Internal URL for FastAPI (`http://ml-service:8000` in Docker Compose)
- `ML_SERVICE_TIMEOUT_MS`: ML request timeout (default `15000`)
- `DUPLICATE_GEO_RADIUS_METERS`, `DUPLICATE_TIME_WINDOW_HOURS`, `DUPLICATE_SIMILARITY_THRESHOLD`
- `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`: Used once during initial administrator seeding (`npm run seed:prod`)

### ML Service (`ml-service/`)
- `ML_PORT`: Uvicorn port (`8000`)
- `ML_LOG_LEVEL`: `info` | `warning` | `error`
- `ML_MAX_FILE_SIZE_BYTES`: `5242880` (5 MB)
- `IMAGE_CONFIDENCE_THRESHOLD`: Default `0.65`
- `TEXT_CONFIDENCE_THRESHOLD`: Default `0.60`

### Frontend (`frontend/` — Public Variables Only)
- `NEXT_PUBLIC_API_BASE_URL`: Public URL to backend API (e.g., `https://api.civicpulse.gov.in/api/v1`)
- `NEXT_PUBLIC_BACKEND_ORIGIN`: Public backend origin for fallback `/uploads` asset resolution
- `NEXT_PUBLIC_OSM_TILE_URL`: OpenStreetMap tile URL template (default `https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`)
- `NEXT_PUBLIC_NOMINATIM_EMAIL`: Contact identifier passed to Nominatim reverse geocoding per OSM usage policy

> **Security Rule:** Never place database URIs, JWT secrets, or Cloudinary API keys/secrets in `NEXT_PUBLIC_*` variables.

---

## 3. Containerized Deployment with Docker Compose

### Prerequisites
- Docker Engine / Docker Desktop with Compose v2 (`docker compose version`)
- Strong random secrets generated for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`

### Option A: Full Local Container Stack (including MongoDB 7)
```bash
cp .env.example .env
# Edit .env and set strong JWT_ACCESS_SECRET and JWT_REFRESH_SECRET
docker compose up -d --build
```
Check container health:
```bash
docker compose ps
curl http://localhost:8000/api/v1/health
curl http://localhost:5000/api/v1/health
```
Seed default departments, category routings, indexes, and initial administrator account:
```bash
docker compose exec -e SEED_ADMIN_EMAIL=admin@civic.gov.in -e SEED_ADMIN_PASSWORD='StrongAdminPassword123!' backend npm run seed:prod
docker compose exec backend npm run indexes:sync
```

### Option B: Container Stack with Managed MongoDB Atlas + Live Cloudinary
```bash
cp .env.example .env
# Set MONGODB_URI (mongodb+srv://...), CLOUDINARY_*, JWT_*_SECRET, and NEXT_PUBLIC_* URLs in .env
docker compose -f docker-compose.yml -f docker-compose.atlas.yml up -d --build
docker compose -f docker-compose.yml -f docker-compose.atlas.yml exec backend npm run indexes:sync
docker compose -f docker-compose.yml -f docker-compose.atlas.yml exec -e SEED_ADMIN_EMAIL=admin@civic.gov.in -e SEED_ADMIN_PASSWORD='StrongAdminPassword123!' backend npm run seed:prod
```

---

## 4. Managed Cloud Deployment (Vercel + Render + MongoDB Atlas + Cloudinary)

1. **MongoDB Atlas:**
   - Create an M0/M10+ cluster, configure database user & IP allowlist (or VPC peering / Render outbound IPs), and copy the `mongodb+srv://` URI.
   - Run `npm run indexes:sync` and `npm run seed:prod` against `MONGODB_URI` on initial rollout.
2. **Cloudinary:**
   - Create a Cloudinary product environment and copy `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`.
   - Uploads are segregated into `civic-issues/complaints`, `civic-issues/completion-proofs`, and `civic-issues/profiles` with server-side MIME & `sharp` magic-byte checks.
3. **Render (`render.yaml` Blueprint):**
   - Deploy `civicpulse-ml-service` first (`ml-service/Dockerfile` includes trained artifacts under `ml-service/artifacts/`). Verify `GET /api/v1/health` returns `"image_model_loaded": true` and `"text_models_loaded": true`.
   - Deploy `civicpulse-backend` (`backend/Dockerfile`), setting `ML_SERVICE_URL` to the ML service URL, `MONGODB_URI`, `CLOUDINARY_*`, `JWT_*_SECRET`, and `CORS_ORIGIN` (`https://<your-vercel-domain>`).
4. **Vercel (`frontend/vercel.json`):**
   - Import the `frontend/` root directory into Vercel.
   - Set `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_BACKEND_ORIGIN`, `NEXT_PUBLIC_OSM_TILE_URL`, and `NEXT_PUBLIC_NOMINATIM_EMAIL`.
   - Deploy and verify `/login` and API connectivity.

---

## 5. OpenStreetMap & Nominatim Production Policy

- Attribution (`© OpenStreetMap contributors`) is rendered on every citizen, department, and admin Leaflet map (`LeafletMapInner.tsx` and `AdminComplaintMapInner.tsx`).
- Reverse geocoding throttles requests client-side (`>= 1.5s` cooldown) and identifies the app via `NEXT_PUBLIC_NOMINATIM_EMAIL`.
- Public `tile.openstreetmap.org` and `nominatim.openstreetmap.org` are subject to strict fair-use rate limits. For high-traffic municipal deployments, configure `NEXT_PUBLIC_OSM_TILE_URL` to use a licensed tile provider (e.g., MapTiler / Stadia / self-hosted OSM tile server) and proxy/cache reverse-geocoding.

---

## 6. Monitoring, Logging & Health Checks

- **Structured JSON Logs:** Backend (`logger.ts`) and ML Service (`logging_config.py`) output structured JSON logs to stdout/stderr with request IDs (`X-Request-ID`) and credential redaction (`mongodb://***:***@`, `api_secret=[REDACTED]`).
- **Health Endpoints:**
  - `GET /api/v1/health` (ML service): Verifies FastAPI process + both MobileNetV2 and TF-IDF Logistic Regression artifacts loaded.
  - `GET /api/v1/health` (Backend): Returns HTTP `200` (or `503` if MongoDB disconnected) with `{ services: { mongodb, mlService, storage } }`.
- **Audit Trail:** Administrative actions and workflow transitions are persisted in MongoDB `audit_logs` and viewable under `/admin/audit-logs`.

---

## 7. Known Limitations

1. **Docker Daemon Not Verified Locally:** Dockerfiles and Compose manifests were authored and statically checked, but container builds (`docker compose build`) require a host with Docker installed.
2. **External Credentials Required for Cloud Services:** Live MongoDB Atlas connectivity and live Cloudinary image persistence could not be executed in this workspace without real cloud credentials (`MONGODB_URI` / `CLOUDINARY_*`); automated tests verified local `mongod` + local disk fallback + failure redaction.
3. **Ephemeral Local Uploads:** When Cloudinary credentials are absent, images are stored under `backend/uploads/` (persisted in Compose via the `civic_uploads` volume, but not suitable across horizontally scaled stateless containers without Cloudinary).

---

## 8. Rollback Procedures

1. **Application Rollback (Docker Compose):**
   - Tag previous stable images before upgrading (`docker tag civicpulse-backend:latest civicpulse-backend:prev`), or check out the previous Git commit and run:
     ```bash
     git checkout <previous-verified-commit>
     docker compose up -d --build
     ```
2. **Managed Cloud Rollback (Vercel / Render):**
   - **Vercel:** Promote the prior verified deployment from the Vercel Deployments dashboard (`Instant Rollback`).
   - **Render:** Trigger **Rollback to Previous Deploy** on `civicpulse-backend` or `civicpulse-ml-service` and confirm `/api/v1/health` returns `200`.
3. **ML Model Artifact Rollback:**
   - Model artifacts under `ml-service/artifacts/` are immutable per release; revert `ml-service/artifacts/` to the previous versioned artifact set and restart `ml-service`.
4. **Database Safety:**
   - Schema changes across Phases 5–12 are strictly additive; rolling back application code preserves existing `complaints`, `completion_proofs`, `duplicate_complaint_groups`, and `audit_logs` records cleanly.
