import { Types } from "mongoose";
import { workflowRepository } from "../repositories/workflowRepository";
import { NotFoundError } from "../utils/AppError";

export const notificationService = {
  async listForUser(
    userId: string,
    query: {
      page?: number;
      limit?: number;
      unreadOnly?: boolean;
      type?: string;
      dateFrom?: string;
      dateTo?: string;
    }
  ) {
    return workflowRepository.getNotificationsForUser(new Types.ObjectId(userId), query);
  },

  async unreadCount(userId: string) {
    const count = await workflowRepository.getUnreadNotificationCount(new Types.ObjectId(userId));
    return { unreadCount: count };
  },

  async markAsRead(notificationId: string, userId: string) {
    const updated = await workflowRepository.markNotificationRead(
      notificationId,
      new Types.ObjectId(userId)
    );
    if (!updated) {
      throw new NotFoundError("Notification not found.");
    }
    return updated;
  },

  async markAllAsRead(userId: string) {
    const res = await workflowRepository.markAllNotificationsRead(new Types.ObjectId(userId));
    return { modifiedCount: res.modifiedCount };
  },
};
