import { Router } from "express";
import { ROLES } from "../constants/roles";
import { adminHandler } from "../handlers/adminHandler";
import { authenticate, authorizeRoles } from "../middleware/authMiddleware";
import { validateRequest } from "../middleware/validateMiddleware";
import {
  assignComplaintSchema,
  citizenIdParamSchema,
  createDepartmentSchema,
  createOfficerSchema,
  listAuditLogsQuerySchema,
  listCitizensQuerySchema,
  listDuplicatesQuerySchema,
  listProofsQuerySchema,
  reviewDuplicateSchema,
  updateCitizenStatusSchema,
  updateDepartmentSchema,
  updateOfficerSchema,
  upsertRoutingSchema,
  verifyCompletionProofSchema,
} from "../validators/adminValidator";
import { listComplaintsQuerySchema } from "../validators/complaintValidator";

const router = Router();

router.use(authenticate, authorizeRoles(ROLES.ADMIN));

router.get("/departments", adminHandler.listDepartments);
router.post("/departments", validateRequest(createDepartmentSchema), adminHandler.createDepartment);
router.patch("/departments/:id", validateRequest(updateDepartmentSchema), adminHandler.updateDepartment);

router.get("/routing", adminHandler.listRoutings);
router.put("/routing", validateRequest(upsertRoutingSchema), adminHandler.upsertRouting);

router.get("/officers", adminHandler.listOfficers);
router.post("/officers", validateRequest(createOfficerSchema), adminHandler.createOfficer);
router.patch("/officers/:officerId", validateRequest(updateOfficerSchema), adminHandler.updateOfficer);

router.get("/complaints", validateRequest(listComplaintsQuerySchema), adminHandler.listAllComplaints);
router.patch(
  "/complaints/:id/assign",
  validateRequest(assignComplaintSchema),
  adminHandler.assignComplaint
);

router.get(
  "/completion-proofs",
  validateRequest(listProofsQuerySchema),
  adminHandler.listCompletionProofs
);
router.patch(
  "/completion-proofs/:proofId/verify",
  validateRequest(verifyCompletionProofSchema),
  adminHandler.verifyCompletionProof
);

router.get("/duplicates", validateRequest(listDuplicatesQuerySchema), adminHandler.listDuplicateGroups);
router.patch(
  "/duplicates/:groupId/review",
  validateRequest(reviewDuplicateSchema),
  adminHandler.reviewDuplicateGroup
);

router.get("/audit-logs", validateRequest(listAuditLogsQuerySchema), adminHandler.listAuditLogs);

router.get("/citizens", validateRequest(listCitizensQuerySchema), adminHandler.listCitizens);
router.get("/citizens/:citizenId", validateRequest(citizenIdParamSchema), adminHandler.getCitizenDetail);
router.patch(
  "/citizens/:citizenId/status",
  validateRequest(updateCitizenStatusSchema),
  adminHandler.updateCitizenStatus
);

export default router;
