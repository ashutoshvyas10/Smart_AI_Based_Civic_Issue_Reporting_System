import { FilterQuery, Types } from "mongoose";
import { ComplaintStatus } from "../constants/civic";
import { UserRole } from "../constants/roles";
import { AuditLogModel } from "../models/AuditLog";
import { ComplaintAssignmentModel } from "../models/ComplaintAssignment";
import { ComplaintStatusHistoryModel } from "../models/ComplaintStatusHistory";
import { CompletionProofModel, ICompletionProof } from "../models/CompletionProof";
import { DuplicateComplaintGroupModel } from "../models/DuplicateComplaintGroup";
import { NotificationModel } from "../models/Notification";

export const workflowRepository = {
  async addStatusHistory(data: {
    complaintId: Types.ObjectId;
    fromStatus: ComplaintStatus | null;
    toStatus: ComplaintStatus;
    changedBy: Types.ObjectId;
    actorRole: UserRole;
    remarks?: string;
    metadata?: Record<string, unknown>;
  }) {
    return ComplaintStatusHistoryModel.create(data);
  },

  async getStatusHistory(complaintId: string | Types.ObjectId) {
    return ComplaintStatusHistoryModel.find({ complaintId })
      .populate("changedBy", "name email role")
      .sort({ createdAt: 1 });
  },

  async deactivateAssignments(complaintId: Types.ObjectId) {
    await ComplaintAssignmentModel.updateMany(
      { complaintId, isActive: true },
      { isActive: false, unassignedAt: new Date() }
    );
  },

  async createAssignment(data: {
    complaintId: Types.ObjectId;
    departmentId: Types.ObjectId;
    assignedOfficerId?: Types.ObjectId | null;
    assignedBy: Types.ObjectId;
    assignmentType: "auto_ai" | "manual_admin" | "reassignment";
    reason?: string;
  }) {
    return ComplaintAssignmentModel.create(data);
  },

  async getAssignmentsForComplaint(complaintId: string | Types.ObjectId) {
    return ComplaintAssignmentModel.find({ complaintId })
      .populate("departmentId", "name code")
      .populate("assignedBy", "name email role")
      .sort({ assignedAt: -1 });
  },

  async createCompletionProof(data: {
    complaintId: Types.ObjectId;
    departmentId: Types.ObjectId;
    submittedBy: Types.ObjectId;
    description: string;
    images: Array<{ publicId: string; secureUrl: string; originalName?: string }>;
  }) {
    return CompletionProofModel.create(data);
  },

  async findCompletionProofById(proofId: string | Types.ObjectId): Promise<ICompletionProof | null> {
    return CompletionProofModel.findById(proofId)
      .populate("submittedBy", "name email")
      .populate("reviewedBy", "name email");
  },

  async listCompletionProofs(query: {
    status?: "Pending" | "Verified" | "Rejected";
    page?: number;
    limit?: number;
  }) {
    const filter: FilterQuery<ICompletionProof> = {};
    if (query.status) filter.verificationStatus = query.status;

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      CompletionProofModel.find(filter)
        .populate("complaintId", "trackingId title description status priority category images location assignedOfficerId")
        .populate("departmentId", "name code")
        .populate("submittedBy", "name email")
        .populate("reviewedBy", "name email")
        .sort({ submittedAt: -1 })
        .skip(skip)
        .limit(limit),
      CompletionProofModel.countDocuments(filter),
    ]);

    return {
      items,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  },

  async updateCompletionProofReview(
    proofId: Types.ObjectId,
    patch: {
      verificationStatus: "Verified" | "Rejected";
      reviewedBy: Types.ObjectId;
      rejectionReason?: string | null;
      reviewedAt: Date;
    }
  ) {
    return CompletionProofModel.findByIdAndUpdate(proofId, patch, { new: true, runValidators: true });
  },

  async getCompletionProofs(complaintId: string | Types.ObjectId) {
    return CompletionProofModel.find({ complaintId })
      .populate("submittedBy", "name email")
      .populate("reviewedBy", "name email")
      .sort({ submittedAt: -1 });
  },

  async createOrAppendDuplicateGroup(data: {
    primaryComplaintId: Types.ObjectId;
    newComplaintId: Types.ObjectId;
    signals: {
      textSimilarity: number;
      geoDistanceMeters: number;
      timeDiffHours: number;
      imagePhashDistance?: number | null;
      combinedScore: number;
    };
    status: "Flagged" | "Linked";
  }) {
    const existing = await DuplicateComplaintGroupModel.findOne({
      primaryComplaintId: data.primaryComplaintId,
    });
    if (existing) {
      await DuplicateComplaintGroupModel.findByIdAndUpdate(existing._id, {
        $addToSet: { memberComplaintIds: data.newComplaintId },
      });
      return existing;
    }
    return DuplicateComplaintGroupModel.create({
      primaryComplaintId: data.primaryComplaintId,
      memberComplaintIds: [data.primaryComplaintId, data.newComplaintId],
      signals: data.signals,
      status: data.status,
    });
  },

  async createNotification(data: {
    recipientId: Types.ObjectId;
    complaintId?: Types.ObjectId | null;
    type: string;
    title: string;
    message: string;
  }) {
    return NotificationModel.create(data);
  },

  async getNotificationsForUser(
    recipientId: Types.ObjectId,
    query: {
      page?: number;
      limit?: number;
      unreadOnly?: boolean;
      type?: string;
      dateFrom?: string;
      dateTo?: string;
    }
  ) {
    const filter: {
      recipientId: Types.ObjectId;
      isRead?: boolean;
      type?: string;
      createdAt?: { $gte?: Date; $lte?: Date };
    } = { recipientId };
    if (query.unreadOnly) filter.isRead = false;
    if (query.type && query.type.trim()) filter.type = query.type.trim();

    if (query.dateFrom || query.dateTo) {
      const range: { $gte?: Date; $lte?: Date } = {};
      if (query.dateFrom) {
        const start = new Date(query.dateFrom);
        if (!Number.isNaN(start.getTime())) {
          range.$gte = start;
        }
      }
      if (query.dateTo) {
        const end = new Date(
          query.dateTo.length === 10 ? `${query.dateTo}T23:59:59.999Z` : query.dateTo
        );
        if (!Number.isNaN(end.getTime())) {
          range.$lte = end;
        }
      }
      if (range.$gte || range.$lte) {
        filter.createdAt = range;
      }
    }

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const [items, total, unreadCount] = await Promise.all([
      NotificationModel.find(filter)
        .populate("complaintId", "trackingId title status")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      NotificationModel.countDocuments(filter),
      NotificationModel.countDocuments({ recipientId, isRead: false }),
    ]);

    return {
      items,
      unreadCount,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  },

  async getUnreadNotificationCount(recipientId: Types.ObjectId): Promise<number> {
    return NotificationModel.countDocuments({ recipientId, isRead: false });
  },

  async markNotificationRead(notificationId: string, recipientId: Types.ObjectId) {
    return NotificationModel.findOneAndUpdate(
      { _id: notificationId, recipientId },
      { isRead: true, readAt: new Date() },
      { new: true }
    );
  },

  async markAllNotificationsRead(recipientId: Types.ObjectId) {
    return NotificationModel.updateMany(
      { recipientId, isRead: false },
      { isRead: true, readAt: new Date() }
    );
  },

  async addAuditLog(data: {
    actorId?: Types.ObjectId | null;
    actorRole?: string | null;
    action: string;
    resourceType: string;
    resourceId?: string | null;
    metadata?: Record<string, unknown>;
    ipAddress?: string | null;
  }) {
    return AuditLogModel.create(data);
  },

  async listDuplicateGroups(query: {
    status?: "Flagged" | "Linked" | "Confirmed" | "Dismissed";
    page?: number;
    limit?: number;
  }) {
    const filter: FilterQuery<typeof DuplicateComplaintGroupModel> = {};
    if (query.status) {
      filter.status = query.status;
    }

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const complaintFields =
      "trackingId title description category priority status createdAt location images isDuplicateLinked linkedParentComplaintId citizenId departmentId";

    const [items, total] = await Promise.all([
      DuplicateComplaintGroupModel.find(filter)
        .populate({
          path: "primaryComplaintId",
          select: complaintFields,
          populate: [
            { path: "citizenId", select: "name email" },
            { path: "departmentId", select: "name code" },
          ],
        })
        .populate({
          path: "memberComplaintIds",
          select: complaintFields,
          populate: [
            { path: "citizenId", select: "name email" },
            { path: "departmentId", select: "name code" },
          ],
        })
        .populate("reviewedBy", "name email")
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(limit),
      DuplicateComplaintGroupModel.countDocuments(filter),
    ]);

    return {
      items,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  },

  async findDuplicateGroupById(groupId: string | Types.ObjectId) {
    return DuplicateComplaintGroupModel.findById(groupId);
  },

  async updateDuplicateGroup(
    groupId: string | Types.ObjectId,
    patch: Partial<{
      status: "Flagged" | "Linked" | "Confirmed" | "Dismissed";
      reviewedBy: Types.ObjectId | null;
      notes: string;
    }>
  ) {
    return DuplicateComplaintGroupModel.findByIdAndUpdate(groupId, patch, {
      new: true,
      runValidators: true,
    })
      .populate("primaryComplaintId", "trackingId title category priority status")
      .populate("memberComplaintIds", "trackingId title category priority status isDuplicateLinked linkedParentComplaintId")
      .populate("reviewedBy", "name email");
  },

  async listAuditLogs(query: {
    action?: string;
    resourceType?: string;
    page?: number;
    limit?: number;
  }) {
    const filter: Record<string, unknown> = {};
    if (query.action && query.action.trim()) {
      const escaped = query.action.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      filter.action = new RegExp(escaped, "i");
    }
    if (query.resourceType && query.resourceType.trim()) {
      filter.resourceType = query.resourceType.trim();
    }

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 25));
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      AuditLogModel.find(filter)
        .populate("actorId", "name email role")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      AuditLogModel.countDocuments(filter),
    ]);

    return {
      items,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    };
  },
};
