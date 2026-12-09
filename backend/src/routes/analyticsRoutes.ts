import { Router } from "express";
import { ROLES } from "../constants/roles";
import { analyticsHandler } from "../handlers/analyticsHandler";
import {
  authenticate,
  authorizeRoles,
  requireDepartmentOfficerContext,
} from "../middleware/authMiddleware";

const router = Router();

router.use(authenticate);

router.get("/admin", authorizeRoles(ROLES.ADMIN), analyticsHandler.admin);
router.get(
  "/department",
  authorizeRoles(ROLES.DEPARTMENT_OFFICER),
  requireDepartmentOfficerContext,
  analyticsHandler.department
);
router.get("/citizen", authorizeRoles(ROLES.CITIZEN), analyticsHandler.citizen);

export default router;
