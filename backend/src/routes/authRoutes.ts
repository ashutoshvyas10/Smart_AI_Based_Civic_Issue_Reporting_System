import { Router } from "express";
import { authHandler } from "../handlers/authHandler";
import { authenticate } from "../middleware/authMiddleware";
import { authRateLimiter } from "../middleware/rateLimitMiddleware";
import { validateRequest } from "../middleware/validateMiddleware";
import {
  loginSchema,
  refreshTokenSchema,
  registerCitizenSchema,
} from "../validators/authValidator";

const router = Router();

router.post("/register", authRateLimiter, validateRequest(registerCitizenSchema), authHandler.registerCitizen);
router.post("/login", authRateLimiter, validateRequest(loginSchema), authHandler.login);
router.post("/refresh", authRateLimiter, validateRequest(refreshTokenSchema), authHandler.refresh);
router.post("/logout", authenticate, authHandler.logout);
router.get("/me", authenticate, authHandler.me);

export default router;
