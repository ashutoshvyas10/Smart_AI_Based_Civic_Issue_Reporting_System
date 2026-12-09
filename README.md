# CivicPulse AI — Civic Issue Reporting & Management System

Full-stack, AI-assisted municipal grievance reporting and resolution platform built with **Next.js (TypeScript)**, **Node.js + Express (TypeScript)**, **MongoDB (Mongoose)**, and **Python FastAPI** (**MobileNetV2** image classification + **TF-IDF Logistic Regression** text classification).

---

## Core Modules

- **Citizen Portal (`/citizen`, `/citizen/submit`, `/citizen/complaints/[id]`):** Register/login, submit civic issues with photo + OpenStreetMap pin/GPS + multilingual description (English/Hindi/Hinglish), view AI predictions and nearby duplicate warnings, track timeline & completion proof, and reopen unresolved issues.
- **Department Authority Console (`/department`, `/department/complaints/[id]`):** Department-scoped complaint queue, status workflow (`Assigned → Acknowledged → In Progress → Resolved - Awaiting Verification`), mandatory completion proof upload, rejection handling & resubmission, and department SLA analytics.
- **Admin Governance Console (`/admin`, `/admin/map`, `/admin/verification`, `/admin/duplicates`, `/admin/departments`, `/admin/citizens`, `/admin/audit-logs`):** City-wide analytics & KPIs, interactive clustered OpenStreetMap issue explorer, completion proof verification console, duplicate complaint review & linking, department/officer/routing administration, citizen account management, and audit logs.
- **Notification Center (`/notifications`):** Role-scoped notifications with unread tracking, event-type and date filters, and direct issue navigation.
- **ML Inference Service (`ml-service/`):** FastAPI service exposing `/api/v1/predict/image`, `/api/v1/predict/text`, and `/api/v1/predict/combined` with agreement/conflict detection and low-confidence manual review flags.

---

## Repository Structure

```text
civic-issue-platform/
├── backend/            # Express + TypeScript REST API, Mongoose models, auth, workflow, tests
├── frontend/           # Next.js 14 App Router UI, Leaflet OSM components, Vitest & Playwright E2E
├── ml-service/         # FastAPI ML inference service, MobileNetV2 & TF-IDF artifacts, pytest suite
├── docker-compose.yml  # Container orchestration (MongoDB, ML service, Backend, Frontend)
├── docker-compose.atlas.yml # Compose override for external MongoDB Atlas
├── render.yaml         # Render deployment blueprint (ML + Backend)
├── DEPLOYMENT.md       # Full container, Atlas, Cloudinary, cloud deployment & rollback guide
└── ARCHITECTURE.md     # System design reference
```

---

## Quick Start (Local Development)

1. **ML Service:**
   ```bash
   cd ml-service
   .\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
   ```
2. **Main Backend:**
   ```bash
   cd backend
   cp .env.example .env
   npm install
   npm run build
   npm run seed      # Creates default departments & category routings
   npm run dev
   ```
   OpenAPI documentation is available at `http://localhost:5000/api-docs`.
3. **Frontend:**
   ```bash
   cd frontend
   cp .env.local.example .env.local
   npm install
   npm run dev
   ```

---

## Automated Verification Commands

- **ML Service:** `.\.venv\Scripts\python.exe -m pytest tests/test_ml_api_phase4.py -v` (in `ml-service/`)
- **Backend:** `npm run typecheck && npm run build && npm test` (in `backend/`)
- **Frontend Unit/UI:** `npm run typecheck && npm run lint && npm test && npm run build` (in `frontend/`)
- **Full-Stack Browser E2E (Playwright):** `npm run test:e2e` (in `frontend/`)

For containerization, MongoDB Atlas, Cloudinary, Vercel/Render cloud setup, and rollback steps, see [DEPLOYMENT.md](./DEPLOYMENT.md).
