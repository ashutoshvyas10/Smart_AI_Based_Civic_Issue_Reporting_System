import axios from "axios";
import { Request, Response } from "express";
import mongoose from "mongoose";
import { env } from "../config/env";
import { storageService } from "../services/storageService";

export const healthHandler = {
  async check(_req: Request, res: Response): Promise<void> {
    const dbReady = mongoose.connection.readyState === 1;
    let mlHealthy = false;
    try {
      const mlRes = await axios.get(`${env.ML_SERVICE_URL}/api/v1/health`, { timeout: 2000 });
      mlHealthy = mlRes.status === 200;
    } catch {
      mlHealthy = false;
    }

    const storageStatus = storageService.getStorageStatus();

    res.status(dbReady ? 200 : 503).json({
      success: dbReady,
      status: dbReady ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      services: {
        mongodb: dbReady ? "connected" : "disconnected",
        mlService: mlHealthy ? "reachable" : "unreachable",
        storage: storageStatus.provider,
      },
    });
  },
};
