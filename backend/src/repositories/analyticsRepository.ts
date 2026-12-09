import { Types } from "mongoose";
import { ComplaintModel } from "../models/Complaint";
import { ComplaintStatusHistoryModel } from "../models/ComplaintStatusHistory";
import { CompletionProofModel } from "../models/CompletionProof";

const PENDING_STATUSES = ["Submitted", "Under Review", "Assigned", "Acknowledged"];
const IN_PROGRESS_STATUSES = ["In Progress", "Reopened"];

export const analyticsRepository = {
  async getAdminAnalytics() {
    const [
      statusCounts,
      categoryCounts,
      priorityCounts,
      departmentStats,
      resolutionAgg,
      monthlyTrends,
      rejectedProofsCount,
    ] = await Promise.all([
      ComplaintModel.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      ComplaintModel.aggregate([
        {
          $group: {
            _id: { $ifNull: ["$category", "Unassigned / Under Review"] },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
      ]),
      ComplaintModel.aggregate([
        { $group: { _id: "$priority", count: { $sum: 1 } } },
      ]),
      ComplaintModel.aggregate([
        { $match: { departmentId: { $ne: null } } },
        {
          $group: {
            _id: "$departmentId",
            total: { $sum: 1 },
            completed: { $sum: { $cond: [{ $eq: ["$status", "Completed"] }, 1, 0] } },
            awaitingVerification: {
              $sum: { $cond: [{ $eq: ["$status", "Resolved - Awaiting Verification"] }, 1, 0] },
            },
            inProgress: { $sum: { $cond: [{ $in: ["$status", IN_PROGRESS_STATUSES] }, 1, 0] } },
            pending: { $sum: { $cond: [{ $in: ["$status", PENDING_STATUSES] }, 1, 0] } },
            avgResolutionHours: {
              $avg: {
                $cond: [
                  { $and: [{ $eq: ["$status", "Completed"] }, { $ne: ["$completedAt", null] }] },
                  { $divide: [{ $subtract: ["$completedAt", "$createdAt"] }, 3600000] },
                  null,
                ],
              },
            },
          },
        },
        {
          $lookup: {
            from: "departments",
            localField: "_id",
            foreignField: "_id",
            as: "department",
          },
        },
        { $unwind: "$department" },
        {
          $project: {
            departmentId: "$_id",
            departmentName: "$department.name",
            departmentCode: "$department.code",
            total: 1,
            completed: 1,
            awaitingVerification: 1,
            inProgress: 1,
            pending: 1,
            avgResolutionHours: {
              $cond: [
                { $ne: ["$avgResolutionHours", null] },
                { $round: ["$avgResolutionHours", 2] },
                null,
              ],
            },
          },
        },
        { $sort: { total: -1 } },
      ]),
      ComplaintModel.aggregate([
        { $match: { status: "Completed", completedAt: { $ne: null } } },
        {
          $group: {
            _id: null,
            avgHours: {
              $avg: { $divide: [{ $subtract: ["$completedAt", "$createdAt"] }, 3600000] },
            },
          },
        },
      ]),
      ComplaintModel.aggregate([
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
            count: { $sum: 1 },
            completed: { $sum: { $cond: [{ $eq: ["$status", "Completed"] }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      CompletionProofModel.countDocuments({ verificationStatus: "Rejected" }),
    ]);

    const statusMap: Record<string, number> = {};
    let totalComplaints = 0;
    for (const row of statusCounts) {
      statusMap[row._id] = row.count;
      totalComplaints += row.count;
    }

    const sumStatuses = (list: string[]) => list.reduce((acc, s) => acc + (statusMap[s] || 0), 0);

    return {
      totalComplaints,
      pendingComplaints: sumStatuses(PENDING_STATUSES),
      inProgressComplaints: sumStatuses(IN_PROGRESS_STATUSES),
      awaitingVerificationComplaints: statusMap["Resolved - Awaiting Verification"] || 0,
      completedComplaints: statusMap["Completed"] || 0,
      rejectedCompletionProofs: rejectedProofsCount,
      averageResolutionHours:
        resolutionAgg[0]?.avgHours !== undefined && resolutionAgg[0]?.avgHours !== null
          ? Number(resolutionAgg[0].avgHours.toFixed(2))
          : null,
      statusBreakdown: statusMap,
      departmentStats,
      categoryDistribution: categoryCounts.map((c) => ({ category: c._id, count: c.count })),
      priorityDistribution: priorityCounts.map((p) => ({ priority: p._id, count: p.count })),
      monthlyTrends: monthlyTrends.map((m) => ({
        month: m._id,
        total: m.count,
        completed: m.completed,
      })),
    };
  },

  async getDepartmentAnalytics(departmentId: Types.ObjectId) {
    const [statusCounts, resolutionAgg, rejectedProofsCount, priorityCounts] = await Promise.all([
      ComplaintModel.aggregate([
        { $match: { departmentId } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      ComplaintModel.aggregate([
        { $match: { departmentId, status: "Completed", completedAt: { $ne: null } } },
        {
          $group: {
            _id: null,
            avgHours: {
              $avg: { $divide: [{ $subtract: ["$completedAt", "$createdAt"] }, 3600000] },
            },
            minHours: {
              $min: { $divide: [{ $subtract: ["$completedAt", "$createdAt"] }, 3600000] },
            },
            maxHours: {
              $max: { $divide: [{ $subtract: ["$completedAt", "$createdAt"] }, 3600000] },
            },
          },
        },
      ]),
      CompletionProofModel.countDocuments({ departmentId, verificationStatus: "Rejected" }),
      ComplaintModel.aggregate([
        { $match: { departmentId } },
        { $group: { _id: "$priority", count: { $sum: 1 } } },
      ]),
    ]);

    const statusMap: Record<string, number> = {};
    let totalAssigned = 0;
    for (const row of statusCounts) {
      statusMap[row._id] = row.count;
      totalAssigned += row.count;
    }
    const sumStatuses = (list: string[]) => list.reduce((acc, s) => acc + (statusMap[s] || 0), 0);

    return {
      totalAssigned,
      pendingComplaints: sumStatuses(PENDING_STATUSES),
      inProgressComplaints: sumStatuses(IN_PROGRESS_STATUSES),
      awaitingVerification: statusMap["Resolved - Awaiting Verification"] || 0,
      completedComplaints: statusMap["Completed"] || 0,
      rejectedProofsCount,
      resolutionStats: {
        averageResolutionHours:
          resolutionAgg[0]?.avgHours != null ? Number(resolutionAgg[0].avgHours.toFixed(2)) : null,
        minResolutionHours:
          resolutionAgg[0]?.minHours != null ? Number(resolutionAgg[0].minHours.toFixed(2)) : null,
        maxResolutionHours:
          resolutionAgg[0]?.maxHours != null ? Number(resolutionAgg[0].maxHours.toFixed(2)) : null,
      },
      priorityDistribution: priorityCounts.map((p) => ({ priority: p._id, count: p.count })),
      statusBreakdown: statusMap,
    };
  },

  async getCitizenAnalytics(citizenId: Types.ObjectId) {
    const [statusCounts, citizenComplaints] = await Promise.all([
      ComplaintModel.aggregate([
        { $match: { citizenId } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
      ComplaintModel.find({ citizenId }).select("_id trackingId title").sort({ createdAt: -1 }).limit(25),
    ]);

    const complaintIds = citizenComplaints.map((c) => c._id);
    const recentStatusHistory =
      complaintIds.length > 0
        ? await ComplaintStatusHistoryModel.find({ complaintId: { $in: complaintIds } })
            .populate("complaintId", "trackingId title")
            .sort({ createdAt: -1 })
            .limit(30)
        : [];

    const statusMap: Record<string, number> = {};
    let totalSubmitted = 0;
    for (const row of statusCounts) {
      statusMap[row._id] = row.count;
      totalSubmitted += row.count;
    }
    const sumStatuses = (list: string[]) => list.reduce((acc, s) => acc + (statusMap[s] || 0), 0);

    return {
      totalSubmitted,
      pendingComplaints: sumStatuses(PENDING_STATUSES),
      inProgressComplaints: sumStatuses([
        ...IN_PROGRESS_STATUSES,
        "Resolved - Awaiting Verification",
      ]),
      completedComplaints: statusMap["Completed"] || 0,
      statusBreakdown: statusMap,
      recentStatusHistory,
    };
  },
};
