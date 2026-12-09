import { Router } from "express";
import { ROLES } from "../constants/roles";
import { complaintHandler } from "../handlers/complaintHandler";
import { authenticate, authorizeRoles } from "../middleware/authMiddleware";
import { imageUpload } from "../middleware/uploadMiddleware";
import { validateRequest } from "../middleware/validateMiddleware";
import {
  createComplaintSchema,
  listComplaintsQuerySchema,
  reopenComplaintSchema,
} from "../validators/complaintValidator";

const router = Router();

router.use(authenticate);

router.post(
  "/",
  authorizeRoles(ROLES.CITIZEN),
  imageUpload.single("image"),
  validateRequest(createComplaintSchema),
  complaintHandler.create
);

router.get(
  "/my",
  authorizeRoles(ROLES.CITIZEN),
  validateRequest(listComplaintsQuerySchema),
  complaintHandler.listMyComplaints
);

router.get(
  "/:id",
  authorizeRoles(ROLES.CITIZEN, ROLES.DEPARTMENT_OFFICER, ROLES.ADMIN),
  complaintHandler.getById
);

router.post(
  "/:id/reopen",
  authorizeRoles(ROLES.CITIZEN),
  validateRequest(reopenComplaintSchema),
  complaintHandler.reopen
);

export default router;
