import { Router } from "express";
import adminRoutes from "./adminRoutes";
import analyticsRoutes from "./analyticsRoutes";
import authRoutes from "./authRoutes";
import complaintRoutes from "./complaintRoutes";
import departmentRoutes from "./departmentRoutes";
import healthRoutes from "./healthRoutes";
import notificationRoutes from "./notificationRoutes";

const router = Router();

router.use("/health", healthRoutes);
router.use("/auth", authRoutes);
router.use("/complaints", complaintRoutes);
router.use("/department", departmentRoutes);
router.use("/admin", adminRoutes);
router.use("/analytics", analyticsRoutes);
router.use("/notifications", notificationRoutes);

export default router;
