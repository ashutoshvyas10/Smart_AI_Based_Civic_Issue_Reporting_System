import { Router } from "express";
import { healthHandler } from "../handlers/healthHandler";

const router = Router();

router.get("/", healthHandler.check);

export default router;
