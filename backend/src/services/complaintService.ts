import { Types } from "mongoose";
import {
  ALLOWED_STATUS_TRANSITIONS,
  ComplaintStatus,
  DEPARTMENT_OFFICER_ALLOWED_TRANSITIONS,
  IssueCategory,
} from "../constants/civic";
import { ROLES } from "../constants/roles";
import { AuthenticatedUser } from "../middleware/authMiddleware";
import { complaintRepository, ComplaintQueryFilter } from "../repositories/complaintRepository";
import { departmentRepository } from "../repositories/departmentRepository";
import { userRepository } from "../repositories/userRepository";
import { workflowRepository } from "../repositories/workflowRepository";
import { BadRequestError, ForbiddenError, NotFoundError } from "../utils/AppError";
import { computeImageDhash } from "../utils/phash";
import { generateTrackingId } from "../utils/trackingId";
import { duplicateService } from "./duplicateService";
import { mlClientService } from "./mlClientService";
import { storageService } from "./storageService";

export const complaintService = {
  async registerComplaint(
    citizenUser: AuthenticatedUser,
    input: {
      title: string;
      description: string;
      latitude: number;
      longitude: number;
      address: string;
      landmark?: string;
      linkToDuplicateId?: string;
    },
    file?: Express.Multer.File,
    ipAddress?: string
  ) {
    const images = [];
    let primaryPhash: string | null = null;

    if (file) {
      const [uploaded, dhash] = await Promise.all([
        storageService.uploadImage(file, "civic-issues/complaints"),
        computeImageDhash(file.buffer),
      ]);
      primaryPhash = dhash;
      images.push({ ...uploaded, phash: dhash });
    }

    const combinedText = `${input.title}. ${input.description}`;
    const aiPrediction = file
      ? await mlClientService.predictCombined(combinedText, file)
      : await mlClientService.predictTextOnly(combinedText);

    // Conservative routing: never auto-route if uncertain or conflicting
    let assignedCategory: IssueCategory | null = null;
    let assignedDepartmentId: Types.ObjectId | null = null;
    let initialStatus: ComplaintStatus = "Under Review";
    let needsManualReview = true;

    if (aiPrediction.classificationVerified && aiPrediction.finalCategory) {
      const candidateCat = aiPrediction.finalCategory as IssueCategory;
      const routing = await departmentRepository.findRoutingByCategory(candidateCat);
      if (routing && routing.departmentId) {
        const deptId =
          typeof routing.departmentId === "object" && "_id" in routing.departmentId
            ? (routing.departmentId as { _id: Types.ObjectId })._id
            : (routing.departmentId as Types.ObjectId);
        assignedCategory = candidateCat;
        assignedDepartmentId = deptId;
        initialStatus = "Assigned";
        needsManualReview = false;
      }
    }

    const candidateCategoryForDup =
      assignedCategory ||
      aiPrediction.textPredictedCategory ||
      aiPrediction.imagePredictedCategory ||
      null;

    const duplicateCandidates = await duplicateService.findDuplicateCandidates({
      complaintText: combinedText,
      longitude: input.longitude,
      latitude: input.latitude,
      category: candidateCategoryForDup,
      imagePhash: primaryPhash,
    });

    const trackingId = generateTrackingId();
    const complaint = await complaintRepository.create({
      trackingId,
      citizenId: new Types.ObjectId(citizenUser.id),
      title: input.title,
      description: input.description,
      category: assignedCategory,
      priority: aiPrediction.textPredictedPriority ?? "Medium",
      departmentId: assignedDepartmentId,
      status: initialStatus,
      images,
      location: {
        type: "Point",
        coordinates: [input.longitude, input.latitude],
        address: input.address,
        landmark: input.landmark,
      },
      aiPrediction,
      needsManualReview,
    });

    await userRepository.incrementCitizenComplaintCount(new Types.ObjectId(citizenUser.id));

    await workflowRepository.addStatusHistory({
      complaintId: complaint._id,
      fromStatus: null,
      toStatus: "Submitted",
      changedBy: new Types.ObjectId(citizenUser.id),
      actorRole: citizenUser.role,
      remarks: "Complaint submitted by citizen.",
    });

    if (initialStatus === "Assigned" && assignedDepartmentId) {
      await workflowRepository.createAssignment({
        complaintId: complaint._id,
        departmentId: assignedDepartmentId,
        assignedBy: new Types.ObjectId(citizenUser.id),
        assignmentType: "auto_ai",
        reason: `Verified AI prediction routed to category ${assignedCategory}.`,
      });
      await workflowRepository.addStatusHistory({
        complaintId: complaint._id,
        fromStatus: "Submitted",
        toStatus: "Assigned",
        changedBy: new Types.ObjectId(citizenUser.id),
        actorRole: citizenUser.role,
        remarks: `Automatically routed to department for ${assignedCategory}.`,
      });

      const deptOfficers = await userRepository.findOfficersByDepartment(assignedDepartmentId);
      await Promise.all(
        deptOfficers.map((officer) =>
          workflowRepository.createNotification({
            recipientId: officer.userId,
            complaintId: complaint._id,
            type: "COMPLAINT_ASSIGNED",
            title: `New ${complaint.priority} priority complaint (${trackingId})`,
            message: `${input.title} at ${input.address}`,
          })
        )
      );
    } else {
      await workflowRepository.addStatusHistory({
        complaintId: complaint._id,
        fromStatus: "Submitted",
        toStatus: "Under Review",
        changedBy: new Types.ObjectId(citizenUser.id),
        actorRole: citizenUser.role,
        remarks: aiPrediction.warningMessage || "Flagged for manual admin classification review.",
      });
    }

    await duplicateService.recordDuplicateAssociation({
      newComplaint: complaint,
      candidates: duplicateCandidates,
      linkToDuplicateId: input.linkToDuplicateId,
    });

    await workflowRepository.createNotification({
      recipientId: new Types.ObjectId(citizenUser.id),
      complaintId: complaint._id,
      type: "COMPLAINT_SUBMITTED",
      title: `Complaint ${trackingId} received`,
      message:
        initialStatus === "Assigned"
          ? `Your complaint has been routed under ${assignedCategory}.`
          : "Your complaint is under manual review for accurate department routing.",
    });

    await workflowRepository.addAuditLog({
      actorId: new Types.ObjectId(citizenUser.id),
      actorRole: citizenUser.role,
      action: "COMPLAINT_CREATED",
      resourceType: "Complaint",
      resourceId: String(complaint._id),
      metadata: {
        trackingId,
        status: initialStatus,
        needsManualReview,
        duplicateCandidatesCount: duplicateCandidates.length,
      },
      ipAddress,
    });

    const populated = await complaintRepository.findById(complaint._id);
    return {
      complaint: populated,
      duplicateCandidates,
    };
  },

  async getComplaintDetails(complaintId: string, requester: AuthenticatedUser) {
    const complaint = await complaintRepository.findById(complaintId);
    if (!complaint) {
      throw new NotFoundError("Complaint not found.");
    }

    if (requester.role === ROLES.CITIZEN) {
      const ownerId =
        typeof complaint.citizenId === "object" && "_id" in complaint.citizenId
          ? String((complaint.citizenId as { _id: Types.ObjectId })._id)
          : String(complaint.citizenId);
      if (ownerId !== requester.id) {
        throw new ForbiddenError("You can only view your own complaints.");
      }
    } else if (requester.role === ROLES.DEPARTMENT_OFFICER) {
      const deptId = complaint.departmentId
        ? typeof complaint.departmentId === "object" && "_id" in complaint.departmentId
          ? String((complaint.departmentId as { _id: Types.ObjectId })._id)
          : String(complaint.departmentId)
        : null;
      if (!deptId || deptId !== requester.departmentId) {
        throw new ForbiddenError("You can only access complaints assigned to your department.");
      }
    }

    const [statusHistory, assignments, completionProofs] = await Promise.all([
      workflowRepository.getStatusHistory(complaint._id),
      workflowRepository.getAssignmentsForComplaint(complaint._id),
      workflowRepository.getCompletionProofs(complaint._id),
    ]);

    return {
      complaint,
      statusHistory,
      assignments,
      completionProofs,
    };
  },

  async getCitizenComplaints(citizenId: string, query: ComplaintQueryFilter) {
    return complaintRepository.findPaginated({ ...query, citizenId });
  },

  async getDepartmentComplaints(departmentId: string, query: ComplaintQueryFilter) {
    return complaintRepository.findPaginated({ ...query, departmentId });
  },

  async updateStatusByOfficer(
    complaintId: string,
    officer: AuthenticatedUser,
    input: { status: "Acknowledged" | "In Progress"; remarks?: string },
    ipAddress?: string
  ) {
    const complaint = await complaintRepository.findById(complaintId);
    if (!complaint) {
      throw new NotFoundError("Complaint not found.");
    }

    const complaintDeptId = complaint.departmentId
      ? typeof complaint.departmentId === "object" && "_id" in complaint.departmentId
        ? String((complaint.departmentId as { _id: Types.ObjectId })._id)
        : String(complaint.departmentId)
      : null;

    if (!complaintDeptId || complaintDeptId !== officer.departmentId) {
      throw new ForbiddenError("Access denied: complaint is not assigned to your department.");
    }

    if (!DEPARTMENT_OFFICER_ALLOWED_TRANSITIONS.includes(input.status)) {
      throw new BadRequestError("Invalid status transition for department officer.");
    }

    const allowedNext = ALLOWED_STATUS_TRANSITIONS[complaint.status] || [];
    if (!allowedNext.includes(input.status)) {
      throw new BadRequestError(
        `Cannot transition complaint from '${complaint.status}' to '${input.status}'.`
      );
    }

    const prevStatus = complaint.status;
    const updated = await complaintRepository.updateById(complaint._id, {
      status: input.status,
      assignedOfficerId: new Types.ObjectId(officer.id),
    });

    await workflowRepository.addStatusHistory({
      complaintId: complaint._id,
      fromStatus: prevStatus,
      toStatus: input.status,
      changedBy: new Types.ObjectId(officer.id),
      actorRole: officer.role,
      remarks: input.remarks || `Status updated to ${input.status} by department officer.`,
    });

    const citizenObjId =
      typeof complaint.citizenId === "object" && "_id" in complaint.citizenId
        ? (complaint.citizenId as { _id: Types.ObjectId })._id
        : (complaint.citizenId as Types.ObjectId);

    await workflowRepository.createNotification({
      recipientId: citizenObjId,
      complaintId: complaint._id,
      type: input.status === "Acknowledged" ? "COMPLAINT_ACKNOWLEDGED" : "STATUS_UPDATED",
      title: `Complaint ${complaint.trackingId} is now ${input.status}`,
      message: input.remarks || `Department updated status from ${prevStatus} to ${input.status}.`,
    });

    await workflowRepository.addAuditLog({
      actorId: new Types.ObjectId(officer.id),
      actorRole: officer.role,
      action: "COMPLAINT_STATUS_UPDATED",
      resourceType: "Complaint",
      resourceId: String(complaint._id),
      metadata: { fromStatus: prevStatus, toStatus: input.status },
      ipAddress,
    });

    return updated;
  },

  async submitCompletionProof(
    complaintId: string,
    officer: AuthenticatedUser,
    description: string,
    files: Express.Multer.File[],
    ipAddress?: string
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestError("At least one completion proof image is mandatory.");
    }

    const complaint = await complaintRepository.findById(complaintId);
    if (!complaint) {
      throw new NotFoundError("Complaint not found.");
    }

    const complaintDeptId = complaint.departmentId
      ? typeof complaint.departmentId === "object" && "_id" in complaint.departmentId
        ? String((complaint.departmentId as { _id: Types.ObjectId })._id)
        : String(complaint.departmentId)
      : null;

    if (!complaintDeptId || complaintDeptId !== officer.departmentId) {
      throw new ForbiddenError("Access denied: complaint is not assigned to your department.");
    }

    const allowedNext = ALLOWED_STATUS_TRANSITIONS[complaint.status] || [];
    if (!allowedNext.includes("Resolved - Awaiting Verification")) {
      throw new BadRequestError(
        `Complaint must be 'In Progress' before submitting completion proof (current: '${complaint.status}').`
      );
    }

    const uploadedImages = await Promise.all(
      files.map((f) => storageService.uploadImage(f, "civic-issues/completion-proofs"))
    );

    const proof = await workflowRepository.createCompletionProof({
      complaintId: complaint._id,
      departmentId: new Types.ObjectId(officer.departmentId),
      submittedBy: new Types.ObjectId(officer.id),
      description,
      images: uploadedImages.map((img) => ({
        publicId: img.publicId,
        secureUrl: img.secureUrl,
        originalName: img.originalName,
      })),
    });

    const prevStatus = complaint.status;
    const updated = await complaintRepository.updateById(complaint._id, {
      status: "Resolved - Awaiting Verification",
      resolvedAt: new Date(),
    });

    await workflowRepository.addStatusHistory({
      complaintId: complaint._id,
      fromStatus: prevStatus,
      toStatus: "Resolved - Awaiting Verification",
      changedBy: new Types.ObjectId(officer.id),
      actorRole: officer.role,
      remarks: description,
    });

    const citizenObjId =
      typeof complaint.citizenId === "object" && "_id" in complaint.citizenId
        ? (complaint.citizenId as { _id: Types.ObjectId })._id
        : (complaint.citizenId as Types.ObjectId);

    const admins = await userRepository.findActiveAdmins();
    await Promise.all([
      workflowRepository.createNotification({
        recipientId: citizenObjId,
        complaintId: complaint._id,
        type: "COMPLETION_PROOF_UPLOADED",
        title: `Completion proof uploaded for ${complaint.trackingId}`,
        message: "Department submitted completion evidence. Awaiting verification.",
      }),
      ...admins.map((admin) =>
        workflowRepository.createNotification({
          recipientId: admin._id,
          complaintId: complaint._id,
          type: "COMPLETION_PROOF_UPLOADED",
          title: `Completion proof pending verification (${complaint.trackingId})`,
          message: description,
        })
      ),
    ]);

    await workflowRepository.addAuditLog({
      actorId: new Types.ObjectId(officer.id),
      actorRole: officer.role,
      action: "COMPLETION_PROOF_SUBMITTED",
      resourceType: "CompletionProof",
      resourceId: String(proof._id),
      metadata: { complaintId: String(complaint._id), imageCount: uploadedImages.length },
      ipAddress,
    });

    return { complaint: updated, completionProof: proof };
  },

  async reopenComplaint(
    complaintId: string,
    citizen: AuthenticatedUser,
    reason: string,
    ipAddress?: string
  ) {
    const complaint = await complaintRepository.findById(complaintId);
    if (!complaint) {
      throw new NotFoundError("Complaint not found.");
    }

    const ownerId =
      typeof complaint.citizenId === "object" && "_id" in complaint.citizenId
        ? String((complaint.citizenId as { _id: Types.ObjectId })._id)
        : String(complaint.citizenId);

    if (ownerId !== citizen.id) {
      throw new ForbiddenError("You can only reopen your own complaints.");
    }

    const allowedNext = ALLOWED_STATUS_TRANSITIONS[complaint.status] || [];
    if (!allowedNext.includes("Reopened")) {
      throw new BadRequestError(
        `Complaint cannot be reopened from status '${complaint.status}'.`
      );
    }

    const prevStatus = complaint.status;
    const updated = await complaintRepository.updateById(complaint._id, {
      status: "Reopened",
      completedAt: null,
      reopenedCount: (complaint.reopenedCount || 0) + 1,
    });

    await workflowRepository.addStatusHistory({
      complaintId: complaint._id,
      fromStatus: prevStatus,
      toStatus: "Reopened",
      changedBy: new Types.ObjectId(citizen.id),
      actorRole: citizen.role,
      remarks: reason,
    });

    const admins = await userRepository.findActiveAdmins();
    const deptId = complaint.departmentId
      ? typeof complaint.departmentId === "object" && "_id" in complaint.departmentId
        ? (complaint.departmentId as { _id: Types.ObjectId })._id
        : (complaint.departmentId as Types.ObjectId)
      : null;
    const deptOfficers = deptId ? await userRepository.findOfficersByDepartment(deptId) : [];

    await Promise.all([
      ...deptOfficers.map((off) =>
        workflowRepository.createNotification({
          recipientId: off.userId,
          complaintId: complaint._id,
          type: "COMPLAINT_REOPENED",
          title: `Complaint ${complaint.trackingId} was reopened by citizen`,
          message: reason,
        })
      ),
      ...admins.map((adm) =>
        workflowRepository.createNotification({
          recipientId: adm._id,
          complaintId: complaint._id,
          type: "COMPLAINT_REOPENED",
          title: `Complaint ${complaint.trackingId} reopened`,
          message: reason,
        })
      ),
    ]);

    await workflowRepository.addAuditLog({
      actorId: new Types.ObjectId(citizen.id),
      actorRole: citizen.role,
      action: "COMPLAINT_REOPENED",
      resourceType: "Complaint",
      resourceId: String(complaint._id),
      metadata: { fromStatus: prevStatus, reason },
      ipAddress,
    });

    return updated;
  },
};
