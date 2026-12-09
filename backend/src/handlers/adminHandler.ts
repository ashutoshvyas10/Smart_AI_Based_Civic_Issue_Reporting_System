import { NextFunction, Request, Response } from "express";
import { adminService } from "../services/adminService";
import { UnauthorizedError } from "../utils/AppError";
import { sendSuccess } from "../utils/apiResponse";

export const adminHandler = {
  async listDepartments(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const items = await adminService.listDepartments();
      sendSuccess(res, items, "Departments fetched.", 200);
    } catch (err) {
      next(err);
    }
  },

  async createDepartment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const dept = await adminService.createDepartment(req.body, req.user, req.ip);
      sendSuccess(res, dept, "Department created.", 201);
    } catch (err) {
      next(err);
    }
  },

  async listRoutings(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const routings = await adminService.listCategoryRoutings();
      sendSuccess(res, routings, "Category routings fetched.", 200);
    } catch (err) {
      next(err);
    }
  },

  async upsertRouting(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const routing = await adminService.upsertCategoryRouting(req.body, req.user, req.ip);
      sendSuccess(res, routing, "Category routing saved.", 200);
    } catch (err) {
      next(err);
    }
  },

  async createOfficer(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const created = await adminService.createDepartmentOfficer(req.body, req.user, req.ip);
      sendSuccess(res, created, "Department officer account created.", 201);
    } catch (err) {
      next(err);
    }
  },

  async listAllComplaints(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await adminService.listAllComplaints(req.query as Record<string, unknown>);
      sendSuccess(res, result.items, "All complaints fetched.", 200, {
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  },

  async assignComplaint(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const updated = await adminService.assignOrReassignComplaint(
        String(req.params.id),
        req.body,
        req.user,
        req.ip
      );
      sendSuccess(res, updated, "Complaint assigned successfully.", 200);
    } catch (err) {
      next(err);
    }
  },

  async listCompletionProofs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await adminService.listCompletionProofs(req.query as Record<string, unknown>);
      sendSuccess(res, result.items, "Completion proofs fetched.", 200, {
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  },

  async verifyCompletionProof(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const result = await adminService.verifyCompletionProof(
        String(req.params.proofId),
        req.body,
        req.user,
        req.ip
      );
      sendSuccess(
        res,
        result,
        req.body.decision === "approve"
          ? "Completion proof approved and complaint marked Completed."
          : "Completion proof rejected and complaint returned to In Progress.",
        200
      );
    } catch (err) {
      next(err);
    }
  },

  async updateDepartment(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const updated = await adminService.updateDepartment(
        String(req.params.id),
        req.body,
        req.user,
        req.ip
      );
      sendSuccess(res, updated, "Department updated successfully.", 200);
    } catch (err) {
      next(err);
    }
  },

  async listOfficers(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const officers = await adminService.listOfficers();
      sendSuccess(res, officers, "Department officers fetched.", 200);
    } catch (err) {
      next(err);
    }
  },

  async updateOfficer(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const updated = await adminService.updateOfficer(
        String(req.params.officerId),
        req.body,
        req.user,
        req.ip
      );
      sendSuccess(res, updated, "Department officer updated successfully.", 200);
    } catch (err) {
      next(err);
    }
  },

  async listDuplicateGroups(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await adminService.listDuplicateGroups(req.query as Record<string, unknown>);
      sendSuccess(res, result.items, "Duplicate complaint groups fetched.", 200, {
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  },

  async reviewDuplicateGroup(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const updated = await adminService.reviewDuplicateGroup(
        String(req.params.groupId),
        req.body,
        req.user,
        req.ip
      );
      sendSuccess(
        res,
        updated,
        req.body.decision === "confirm"
          ? "Duplicate complaint group confirmed and complaints linked."
          : "Duplicate complaint group dismissed and complaints unlinked.",
        200
      );
    } catch (err) {
      next(err);
    }
  },

  async listAuditLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await adminService.listAuditLogs(req.query as Record<string, unknown>);
      sendSuccess(res, result.items, "Audit logs fetched.", 200, {
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  },

  async listCitizens(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await adminService.listCitizens(req.query as Record<string, unknown>);
      sendSuccess(res, result.items, "Citizens fetched.", 200, {
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  },

  async getCitizenDetail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const detail = await adminService.getCitizenDetail(String(req.params.citizenId));
      sendSuccess(res, detail, "Citizen details fetched.", 200);
    } catch (err) {
      next(err);
    }
  },

  async updateCitizenStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const updated = await adminService.updateCitizenStatus(
        String(req.params.citizenId),
        req.body,
        req.user,
        req.ip
      );
      sendSuccess(
        res,
        updated,
        req.body.isActive
          ? "Citizen account activated successfully."
          : "Citizen account deactivated successfully.",
        200
      );
    } catch (err) {
      next(err);
    }
  },
};
