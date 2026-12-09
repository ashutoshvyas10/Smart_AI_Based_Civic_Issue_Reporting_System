import { Router } from "express";
import { ROLES } from "../constants/roles";
import { departmentHandler } from "../handlers/departmentHandler";
import {
  authenticate,
  authorizeRoles,
  requireDepartmentOfficerContext,
} from "../middleware/authMiddleware";
import { imageUpload } from "../middleware/uploadMiddleware";
import { validateRequest } from "../middleware/validateMiddleware";
import {
  listComplaintsQuerySchema,
  submitCompletionProofSchema,
  updateOfficerStatusSchema,
} from "../validators/complaintValidator";

const router = Router();

router.use(authenticate, authorizeRoles(ROLES.DEPARTMENT_OFFICER), requireDepartmentOfficerContext);

router.get(
  "/complaints",
  validateRequest(listComplaintsQuerySchema),
  departmentHandler.listAssignedComplaints
);

router.patch(
  "/complaints/:id/status",
  validateRequest(updateOfficerStatusSchema),
  departmentHandler.updateStatus
);

router.post(
  "/complaints/:id/completion-proof",
  imageUpload.array("images", 4),
  validateRequest(submitCompletionProofSchema),
  departmentHandler.submitCompletionProof
);

export default router;
