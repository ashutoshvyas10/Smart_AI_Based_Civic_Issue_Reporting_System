import { Router } from "express";
import { notificationHandler } from "../handlers/notificationHandler";
import { authenticate } from "../middleware/authMiddleware";
import { validateRequest } from "../middleware/validateMiddleware";
import {
  listNotificationsSchema,
  markNotificationReadSchema,
} from "../validators/notificationValidator";

const router = Router();

router.use(authenticate);

router.get("/", validateRequest(listNotificationsSchema), notificationHandler.list);
router.get("/unread-count", notificationHandler.unreadCount);
router.patch("/read-all", notificationHandler.markAllRead);
router.patch("/:id/read", validateRequest(markNotificationReadSchema), notificationHandler.markRead);

export default router;
