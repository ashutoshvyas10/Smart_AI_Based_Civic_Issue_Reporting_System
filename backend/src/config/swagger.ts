export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "Civic Issue Reporting & Management System API",
    version: "1.0.0",
    description:
      "REST API for citizen civic issue reporting, AI-assisted classification/routing, duplicate detection, department workflow, and administrative governance.",
  },
  servers: [{ url: "/api/v1", description: "Version 1 API" }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
    },
  },
  paths: {
    "/health": {
      get: {
        tags: ["Health"],
        summary: "Service, MongoDB, and ML service health check",
        responses: { "200": { description: "Healthy" }, "503": { description: "Degraded" } },
      },
    },
    "/auth/register": {
      post: {
        tags: ["Authentication"],
        summary: "Register a new citizen account",
        responses: { "201": { description: "Registered" }, "409": { description: "Email exists" } },
      },
    },
    "/auth/login": {
      post: {
        tags: ["Authentication"],
        summary: "Authenticate citizen, department officer, or administrator",
        responses: { "200": { description: "Authenticated" }, "401": { description: "Invalid credentials" } },
      },
    },
    "/auth/refresh": {
      post: {
        tags: ["Authentication"],
        summary: "Rotate refresh token and issue new access token",
        responses: { "200": { description: "Refreshed" }, "401": { description: "Invalid refresh token" } },
      },
    },
    "/auth/logout": {
      post: {
        tags: ["Authentication"],
        summary: "Revoke refresh token and clear session cookie",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Logged out" } },
      },
    },
    "/auth/me": {
      get: {
        tags: ["Authentication"],
        summary: "Fetch authenticated user profile",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Profile returned" } },
      },
    },
    "/complaints": {
      post: {
        tags: ["Citizen Complaints"],
        summary: "Register a complaint with text, image, coordinates, AI triage, and duplicate detection",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Complaint created" }, "400": { description: "Validation error" } },
      },
    },
    "/complaints/my": {
      get: {
        tags: ["Citizen Complaints"],
        summary: "List citizen's own complaint history (paginated)",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Complaint list" } },
      },
    },
    "/complaints/{id}": {
      get: {
        tags: ["Complaints"],
        summary: "Get complaint details, status history, assignments, and completion proofs",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Details" }, "403": { description: "Forbidden" }, "404": { description: "Not found" } },
      },
    },
    "/department/complaints": {
      get: {
        tags: ["Department Officer"],
        summary: "List complaints assigned exclusively to officer's department",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Department queue" } },
      },
    },
    "/department/complaints/{id}/status": {
      patch: {
        tags: ["Department Officer"],
        summary: "Acknowledge or move assigned department complaint to In Progress",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Status updated" }, "403": { description: "Forbidden" } },
      },
    },
    "/department/complaints/{id}/completion-proof": {
      post: {
        tags: ["Department Officer"],
        summary: "Submit mandatory completion description and proof images",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "201": { description: "Submitted for verification" }, "400": { description: "Validation error" } },
      },
    },
    "/admin/departments": {
      get: {
        tags: ["Admin"],
        summary: "List all departments",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Departments list" } },
      },
      post: {
        tags: ["Admin"],
        summary: "Create a department",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Created" } },
      },
    },
    "/admin/routing": {
      get: {
        tags: ["Admin"],
        summary: "List configurable category-to-department routings",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Routings list" } },
      },
      put: {
        tags: ["Admin"],
        summary: "Configure category-to-department routing",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Routing saved" } },
      },
    },
    "/admin/officers": {
      get: {
        tags: ["Admin"],
        summary: "List all department officers with department and account status",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Officers list" } },
      },
      post: {
        tags: ["Admin"],
        summary: "Provision a department officer account",
        security: [{ bearerAuth: [] }],
        responses: { "201": { description: "Officer created" } },
      },
    },
    "/admin/complaints": {
      get: {
        tags: ["Admin"],
        summary: "Monitor all complaints across departments and manual review queue",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "All complaints" } },
      },
    },
    "/admin/complaints/{id}/assign": {
      patch: {
        tags: ["Admin"],
        summary: "Assign or reassign a complaint to a department",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Assigned" } },
      },
    },
    "/admin/completion-proofs": {
      get: {
        tags: ["Admin"],
        summary: "List completion proofs pending or reviewed",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Completion proofs list" } },
      },
    },
    "/admin/completion-proofs/{proofId}/verify": {
      patch: {
        tags: ["Admin"],
        summary: "Approve or reject completion proof (mandatory rejection reason on reject)",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "proofId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Verification decision recorded" }, "400": { description: "Invalid decision or missing reason" } },
      },
    },
    "/admin/departments/{id}": {
      patch: {
        tags: ["Admin"],
        summary: "Update department details, SLA hours, or active status",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Department updated" }, "404": { description: "Not found" } },
      },
    },
    "/admin/officers/{officerId}": {
      patch: {
        tags: ["Admin"],
        summary: "Reassign department, update designation, availability, or active status",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "officerId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Officer updated" }, "404": { description: "Not found" } },
      },
    },
    "/admin/duplicates": {
      get: {
        tags: ["Admin"],
        summary: "List duplicate complaint groups with similarity signals and populated member complaints",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Duplicate groups list" } },
      },
    },
    "/admin/duplicates/{groupId}/review": {
      patch: {
        tags: ["Admin"],
        summary: "Confirm or dismiss a duplicate complaint group without deleting citizen complaints",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "groupId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Duplicate group reviewed" }, "404": { description: "Not found" } },
      },
    },
    "/admin/audit-logs": {
      get: {
        tags: ["Admin"],
        summary: "List paginated administrative and workflow audit logs",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Audit logs list" } },
      },
    },
    "/admin/citizens": {
      get: {
        tags: ["Admin"],
        summary: "List paginated citizen accounts with profile details and complaint counts",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Citizens list" } },
      },
    },
    "/admin/citizens/{citizenId}": {
      get: {
        tags: ["Admin"],
        summary: "Inspect citizen profile and complaint history",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "citizenId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Citizen details" }, "404": { description: "Not found" } },
      },
    },
    "/admin/citizens/{citizenId}/status": {
      patch: {
        tags: ["Admin"],
        summary: "Activate or deactivate a citizen account while preserving complaint history",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "citizenId", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Citizen status updated" }, "404": { description: "Not found" } },
      },
    },
    "/complaints/{id}/reopen": {
      post: {
        tags: ["Citizen Complaints"],
        summary: "Reopen a resolved or completed complaint with a reason",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Complaint reopened" }, "403": { description: "Forbidden" } },
      },
    },
    "/analytics/admin": {
      get: {
        tags: ["Analytics"],
        summary: "Admin platform-wide complaint, department, category, priority, and trend aggregations",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Admin analytics" } },
      },
    },
    "/analytics/department": {
      get: {
        tags: ["Analytics"],
        summary: "Department-scoped complaint and resolution analytics",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Department analytics" } },
      },
    },
    "/analytics/citizen": {
      get: {
        tags: ["Analytics"],
        summary: "Citizen complaint summary and status history",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Citizen analytics" } },
      },
    },
    "/notifications": {
      get: {
        tags: ["Notifications"],
        summary: "Get paginated notifications and unread count for authenticated user",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Notifications list" } },
      },
    },
    "/notifications/unread-count": {
      get: {
        tags: ["Notifications"],
        summary: "Get unread notification count",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Unread count" } },
      },
    },
    "/notifications/read-all": {
      patch: {
        tags: ["Notifications"],
        summary: "Mark all notifications as read",
        security: [{ bearerAuth: [] }],
        responses: { "200": { description: "Marked all read" } },
      },
    },
    "/notifications/{id}/read": {
      patch: {
        tags: ["Notifications"],
        summary: "Mark a single notification as read",
        security: [{ bearerAuth: [] }],
        parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Marked read" } },
      },
    },
  },
};
