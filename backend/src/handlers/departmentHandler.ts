import { NextFunction, Request, Response } from "express";
import { complaintService } from "../services/complaintService";
import { UnauthorizedError } from "../utils/AppError";
import { sendSuccess } from "../utils/apiResponse";

export const departmentHandler = {
  async listAssignedComplaints(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user?.departmentId) throw new UnauthorizedError();
      const result = await complaintService.getDepartmentComplaints(
        req.user.departmentId,
        req.query as Record<string, unknown>
      );
      sendSuccess(res, result.items, "Department complaints fetched.", 200, {
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  },

  async updateStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const updated = await complaintService.updateStatusByOfficer(
        String(req.params.id),
        req.user,
        req.body,
        req.ip
      );
      sendSuccess(res, updated, "Complaint status updated.", 200);
    } catch (err) {
      next(err);
    }
  },

  async submitCompletionProof(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const files = (req.files as Express.Multer.File[]) || (req.file ? [req.file] : []);
      const result = await complaintService.submitCompletionProof(
        String(req.params.id),
        req.user,
        req.body.description,
        files,
        req.ip
      );
      sendSuccess(res, result, "Completion proof submitted for verification.", 201);
    } catch (err) {
      next(err);
    }
  },
};
