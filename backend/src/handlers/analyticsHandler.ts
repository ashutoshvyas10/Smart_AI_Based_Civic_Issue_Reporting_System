import { NextFunction, Request, Response } from "express";
import { analyticsService } from "../services/analyticsService";
import { UnauthorizedError } from "../utils/AppError";
import { sendSuccess } from "../utils/apiResponse";

export const analyticsHandler = {
  async admin(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const stats = await analyticsService.getAdminAnalytics();
      sendSuccess(res, stats, "Admin analytics fetched.", 200);
    } catch (err) {
      next(err);
    }
  },

  async department(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user?.departmentId) throw new UnauthorizedError();
      const stats = await analyticsService.getDepartmentAnalytics(req.user.departmentId);
      sendSuccess(res, stats, "Department analytics fetched.", 200);
    } catch (err) {
      next(err);
    }
  },

  async citizen(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const stats = await analyticsService.getCitizenAnalytics(req.user.id);
      sendSuccess(res, stats, "Citizen analytics fetched.", 200);
    } catch (err) {
      next(err);
    }
  },
};
