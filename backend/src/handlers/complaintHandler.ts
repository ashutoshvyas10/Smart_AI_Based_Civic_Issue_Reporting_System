import { NextFunction, Request, Response } from "express";
import { complaintService } from "../services/complaintService";
import { UnauthorizedError } from "../utils/AppError";
import { sendSuccess } from "../utils/apiResponse";

export const complaintHandler = {
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const result = await complaintService.registerComplaint(
        req.user,
        req.body,
        req.file,
        req.ip
      );
      sendSuccess(res, result, "Complaint submitted successfully.", 201);
    } catch (err) {
      next(err);
    }
  },

  async listMyComplaints(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const result = await complaintService.getCitizenComplaints(req.user.id, req.query as Record<string, unknown>);
      sendSuccess(res, result.items, "Citizen complaints fetched.", 200, {
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  },

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const result = await complaintService.getComplaintDetails(String(req.params.id), req.user);
      sendSuccess(res, result, "Complaint details fetched.", 200);
    } catch (err) {
      next(err);
    }
  },

  async reopen(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const updated = await complaintService.reopenComplaint(
        String(req.params.id),
        req.user,
        req.body.reason,
        req.ip
      );
      sendSuccess(res, updated, "Complaint reopened successfully.", 200);
    } catch (err) {
      next(err);
    }
  },
};
