import { FilterQuery, Types } from "mongoose";
import { ComplaintStatus, IssueCategory, Priority } from "../constants/civic";
import { ComplaintModel, IComplaint } from "../models/Complaint";

export interface ComplaintQueryFilter {
  citizenId?: string | Types.ObjectId;
  departmentId?: string | Types.ObjectId;
  status?: ComplaintStatus;
  priority?: Priority;
  category?: IssueCategory;
  search?: string;
  sortBy?: "createdAt" | "priority" | "status";
  sortOrder?: "asc" | "desc";
  needsManualReview?: boolean;
  page?: number;
  limit?: number;
}

export const complaintRepository = {
  async create(data: Partial<IComplaint>): Promise<IComplaint> {
    return ComplaintModel.create(data);
  },

  async findById(id: string | Types.ObjectId): Promise<IComplaint | null> {
    return ComplaintModel.findById(id)
      .populate("citizenId", "name email role")
      .populate("departmentId", "name code contactEmail slaHours")
      .populate("assignedOfficerId", "name email");
  },

  async findByTrackingId(trackingId: string): Promise<IComplaint | null> {
    return ComplaintModel.findOne({ trackingId: trackingId.toUpperCase() })
      .populate("citizenId", "name email role")
      .populate("departmentId", "name code contactEmail slaHours");
  },

  async findPaginated(query: ComplaintQueryFilter) {
    const filter: FilterQuery<IComplaint> = {};
    if (query.citizenId) filter.citizenId = query.citizenId;
    if (query.departmentId) filter.departmentId = query.departmentId;
    if (query.status) filter.status = query.status;
    if (query.priority) filter.priority = query.priority;
    if (query.category) filter.category = query.category;
    if (typeof query.needsManualReview === "boolean") {
      filter.needsManualReview = query.needsManualReview;
    }
    if (query.search && query.search.trim().length > 0) {
      const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(escaped, "i");
      filter.$or = [{ trackingId: regex }, { title: regex }, { description: regex }];
    }

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;
    const sortField = query.sortBy || "createdAt";
    const sortDir = query.sortOrder === "asc" ? 1 : -1;

    const [items, total] = await Promise.all([
      ComplaintModel.find(filter)
        .populate("citizenId", "name email")
        .populate("departmentId", "name code")
        .populate("assignedOfficerId", "name email")
        .sort({ [sortField]: sortDir })
        .skip(skip)
        .limit(limit),
      ComplaintModel.countDocuments(filter),
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  },

  async findNearbyRecentCandidates(params: {
    longitude: number;
    latitude: number;
    maxDistanceMeters: number;
    sinceDate: Date;
    category?: string | null;
    excludeId?: Types.ObjectId;
  }): Promise<IComplaint[]> {
    const filter: FilterQuery<IComplaint> = {
      location: {
        $nearSphere: {
          $geometry: {
            type: "Point",
            coordinates: [params.longitude, params.latitude],
          },
          $maxDistance: params.maxDistanceMeters,
        },
      },
      createdAt: { $gte: params.sinceDate },
      status: { $nin: ["Rejected", "Duplicate"] },
    };
    if (params.category) {
      filter.category = params.category;
    }
    if (params.excludeId) {
      filter._id = { $ne: params.excludeId };
    }
    return ComplaintModel.find(filter).limit(15);
  },

  async updateById(id: string | Types.ObjectId, patch: Partial<IComplaint>): Promise<IComplaint | null> {
    return ComplaintModel.findByIdAndUpdate(id, patch, { new: true, runValidators: true });
  },
};
