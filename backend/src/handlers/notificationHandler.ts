import { NextFunction, Request, Response } from "express";
import { notificationService } from "../services/notificationService";
import { UnauthorizedError } from "../utils/AppError";
import { sendSuccess } from "../utils/apiResponse";

export const notificationHandler = {
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const result = await notificationService.listForUser(
        req.user.id,
        req.query as Record<string, unknown>
      );
      sendSuccess(res, result.items, "Notifications fetched.", 200, {
        unreadCount: result.unreadCount,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  },

  async unreadCount(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const data = await notificationService.unreadCount(req.user.id);
      sendSuccess(res, data, "Unread notification count fetched.", 200);
    } catch (err) {
      next(err);
    }
  },

  async markRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const updated = await notificationService.markAsRead(String(req.params.id), req.user.id);
      sendSuccess(res, updated, "Notification marked as read.", 200);
    } catch (err) {
      next(err);
    }
  },

  async markAllRead(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) throw new UnauthorizedError();
      const result = await notificationService.markAllAsRead(req.user.id);
      sendSuccess(res, result, "All notifications marked as read.", 200);
    } catch (err) {
      next(err);
    }
  },
};
