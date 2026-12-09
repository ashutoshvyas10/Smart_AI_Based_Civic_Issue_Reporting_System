# System Architecture — AI-Based Civic Issue Reporting and Management System

## 1. System Overview

This platform is a three-tier production web system composed of:

1. **Frontend (`frontend/`)**: Next.js (App Router) + React + TypeScript + Tailwind CSS + Leaflet/React-Leaflet (OpenStreetMap + Nominatim). Provides separate role-based workspaces for **Citizen**, **Department Authority**, and **Admin**.
2. **Main Backend (`backend/`)**: Node.js + Express + TypeScript REST API (`backend/src/`) owning authentication, RBAC, department routing, complaint lifecycle, duplicate detection, mandatory completion evidence verification, notifications, audit logs, and analytics.
3. **ML Service (`ml-service/`)**: Python FastAPI microservice owning MobileNetV2 image classification, TF-IDF + Logistic Regression text classification (category + priority), combined multimodal agreement/manual-review evaluation, and model artifact loading at startup.
4. **Data & Infrastructure**:
   - **MongoDB (Atlas / Mongoose)** for transactional state, geospatial `2dsphere` queries, and audit trails.
   - **Cloudinary** for separate storage of original citizen images, department completion proof images, and optional profile avatars.
   - **OpenStreetMap + Nominatim** for interactive mapping and rate-limited geocoding with required attribution.

```mermaid
flowchart LR
    FE["Next.js TS Frontend<br/>(Citizen / Authority / Admin)"] -->|REST + JWT Cookies| BE["Express TS Backend<br/>(Layered Architecture)"]
    BE -->|Multipart / JSON| ML["FastAPI ML Service<br/>(MobileNetV2 + TF-IDF LR)"]
    BE -->|Mongoose + 2dsphere| DB[("MongoDB")]
    BE -->|Signed / Validated Upload| CLD["Cloudinary CDN"]
    FE -->|Tiles + Geocode| OSM["OpenStreetMap & Nominatim"]
```

---

## 2. Layered Backend Architecture (`backend/src/`)

Strictly separates HTTP transport, validation, business logic, and persistence:

- `server.ts` — Process bootstrap, environment validation, graceful shutdown, DB connection.
- `app.ts` — Express setup (Helmet, CORS, compression, cookie-parser, rate limiting, request logging, route mounting, centralized error handler).
- `config/` — Environment schema, MongoDB connection, Cloudinary SDK, ML client settings.
- `constants/` — Issue categories, complaint statuses & legal transition map, roles, priority/severity/urgency enums.
- `models/` — Mongoose schemas & indexes (`User`, `Department`, `CategoryRouting`, `Complaint`, `ComplaintAssignment`, `ComplaintStatusHistory`, `CompletionEvidence`, `DuplicateComplaintGroup`, `Notification`, `AuditLog`).
- `validators/` — Zod/Joi request schemas for auth, complaints, evidence, departments, admin routing, duplicates.
- `middleware/` — JWT verification, refresh-token rotation, RBAC (`citizen` | `authority` | `admin`), department-ownership guard, multer memory upload validation (MIME + size), rate limiters, centralized error handler.
- `repositories/` — Pure MongoDB/Mongoose queries, aggregations, pagination, and geospatial searches.
- `services/` — Business workflows:
  - `authService` (Argon2/bcrypt hashing, JWT access + HTTP-only refresh tokens)
  - `complaintService` (submission orchestration, ML fusion, routing, status state machine)
  - `duplicateService` (text similarity + image perceptual hash + geo distance + time window)
  - `evidenceService` (immutable completion proof submission, verification, rejection & resubmission)
  - `departmentService` & `routingService` (dynamic category-to-department mapping, zero hardcoded IDs)
  - `notificationService` (extensible in-app + future email/SMS channel interface)
  - `analyticsService` & `auditService`
- `handlers/` — Thin HTTP controllers parsing validated DTOs and formatting standardized JSON responses `{ success, message, data, meta }`.
- `routes/` — Versioned `/api/v1/*` Express routers wiring middleware, validators, and handlers.
- `utils/` — Perceptual hash helper, normalized text similarity, AppError classes, logger.

---

## 3. Modular ML Service Architecture (`ml-service/`)

- `main.py` — FastAPI lifespan loads MobileNetV2 Keras model, TF-IDF + Logistic Regression pipelines, and class mappings **once at startup**.
- `routers/` — `/health`, `/api/v1/predict/image`, `/api/v1/predict/text`, `/api/v1/predict/combined`.
- `middleware/` — Request ID / logging, payload & file size guard, structured exception handlers.
- `handlers/` — Request orchestration for single and combined predictions.
- `services/` — Image preprocessing (`224x224` + `mobilenet_v2.preprocess_input`), text inference, multimodal agreement & low-confidence manual-review flagging, configurable department recommendation.
- `repositories/` — Model artifact loader (`artifacts/`).
- `training/` — Dataset inspection, leakage-free splitting, MobileNetV2 training, 5,000-record synthetic dataset generator, TF-IDF + Logistic Regression training & evaluation.
- `artifacts/` — Persisted models, reports, and confusion matrices (`mobilenetv2_model.keras`, `category_classifier.joblib`, `priority_classifier.joblib`, JSON reports, PNG confusion matrices).

---

## 4. MongoDB Schema & Index Plan

| Collection | Key Fields | Critical Indexes |
| --- | --- | --- |
| `users` | `name`, `email`, `passwordHash`, `role`, `departmentId` (for authority), `avatar`, `isActive`, `refreshTokenHash` | `email` (unique), `role`, `departmentId` |
| `departments` | `name`, `code`, `description`, `isActive`, `contactEmail` | `code` (unique), `name` (unique), `isActive` |
| `category_routings` | `category` (`Pothole` \| `Garbage` \| `Water Leakage` \| `Streetlight Damage`), `departmentId`, `slaHours`, `isActive` | `category` (unique) |
| `complaints` | `trackingId`, `citizenId`, `title`, `description`, `images[]` (Cloudinary `publicId`, `secureUrl`, `phash`), `location` (GeoJSON Point + `address`), `aiPrediction` (image/text category, priority, confidences, agreement, `needsManualReview`), `category`, `priority`, `departmentId`, `status`, `duplicateGroupId`, `isDuplicateLinked` | `trackingId` (unique), `location` (`2dsphere`), `(departmentId, status, priority)`, `(citizenId, createdAt)`, `(category, createdAt)` |
| `complaint_assignments` | `complaintId`, `departmentId`, `assignedBy`, `assignedTo`, `reason`, `isActive` | `(complaintId, isActive)`, `(departmentId, isActive)` |
| `complaint_status_history` | `complaintId`, `fromStatus`, `toStatus`, `changedBy`, `actorRole`, `remarks`, `createdAt` | `(complaintId, createdAt)` |
| `completion_evidence` | `complaintId`, `departmentId`, `submittedBy`, `description`, `images[]` (`publicId`, `secureUrl`), `status` (`Pending` \| `Verified` \| `Rejected`), `reviewedBy`, `rejectionReason`, `submittedAt`, `reviewedAt` (append-only; no deletes/overwrites) | `(complaintId, submittedAt)`, `status` |
| `duplicate_complaint_groups` | `primaryComplaintId`, `memberComplaintIds[]`, `similaritySignals`, `status` (`Flagged` \| `Confirmed` \| `Dismissed`), `reviewedBy`, `notes` | `status`, `primaryComplaintId`, `memberComplaintIds` |
| `notifications` | `recipientId`, `type`, `title`, `message`, `complaintId`, `isRead`, `channel` | `(recipientId, isRead, createdAt)` |
| `audit_logs` | `actorId`, `actorRole`, `action`, `resourceType`, `resourceId`, `metadata`, `ipAddress`, `createdAt` | `(resourceType, resourceId)`, `(actorId, createdAt)` |

---

## 5. Raw Image Dataset Inspection Findings (Phase 1)

Inspected `Civic_Issues.v1i.folder.zip` (preserved untouched in `ml-service/datasets/raw/civic_issues_roboflow/`):

- **Total images**: 462 `.jpg` files, all `224x224` RGB, **0 corrupt images**.
- **Original Roboflow split**: `train`: 404, `valid`: 39, `test`: 19 (only 2 `broken streetlights` images in test — insufficient for reliable evaluation).
- **Class counts**: `broken streetlights`: 127, `potholes`: 119, `garbage`: 115, `water pipe leakage`: 101.
- **Duplicate / Leakage Analysis**:
  - Detected **2 exact MD5 duplicate pairs**, **95 exact dHash duplicate groups**, and **65 near-duplicate pairs** (dHash Hamming distance 1–6).
  - Grouping by Roboflow source base filename (`<name>_jpg.rf.<hash>.jpg`) reveals **193 unique source image groups** (`garbage`: 51, `broken streetlights`: 50, `potholes`: 49, `water pipe leakage`: 43).
  - **Phase 2 Strategy**: Cluster all 462 images by connected components of (MD5 match OR dHash Hamming <= 6 OR shared Roboflow source base name), then perform a reproducible stratified **70% train / 15% validation / 15% test** split **at the cluster level** into `ml-service/datasets/processed/`. This guarantees zero data leakage across splits while providing a reliable ~15% untouched test set.

---

## 6. Phased Delivery Plan

1. **Phase 1**: Workspace inspection, raw dataset verification, system architecture & scaffold *(Current)*.
2. **Phase 2**: Cluster-aware dataset split & MobileNetV2 transfer learning + evaluation artifacts.
3. **Phase 3**: 5,000-record India-realistic multilingual text dataset (English/Hindi/Hinglish) & TF-IDF + Logistic Regression models.
4. **Phase 4**: FastAPI ML service endpoints, startup model loading, and ML test suite.
5. **Phase 5**: MongoDB schemas, indexes, repositories, and Express layered backend core.
6. **Phase 6**: Production auth (Argon2/bcrypt, JWT + refresh cookie, RBAC, audit logs, security middleware).
7. **Phase 7**: Citizen dashboard & complaint submission workflow.
8. **Phase 8**: Department authority dashboard & mandatory completion evidence workflow.
9. **Phase 9**: Admin dashboard, dynamic category routing, and duplicate review workflow.
10. **Phase 10**: Full Cloudinary, OpenStreetMap/Leaflet/Nominatim, and notification integration.
11. **Phase 11**: End-to-end & unit/integration testing across ML, backend, and frontend.
12. **Phase 12**: Dockerfiles, `docker-compose.yml`, production build verification, and deployment docs.
