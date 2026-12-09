import bcrypt from "bcryptjs";
import { Types } from "mongoose";
import {
  ALLOWED_STATUS_TRANSITIONS,
  DEFAULT_DEPARTMENT_SEED,
  IssueCategory,
  Priority,
} from "../constants/civic";
import { ROLES } from "../constants/roles";
import { AuthenticatedUser } from "../middleware/authMiddleware";
import { complaintRepository, ComplaintQueryFilter } from "../repositories/complaintRepository";
import { departmentRepository } from "../repositories/departmentRepository";
import { userRepository } from "../repositories/userRepository";
import { workflowRepository } from "../repositories/workflowRepository";
import { BadRequestError, ConflictError, NotFoundError } from "../utils/AppError";

export const adminService = {
  async ensureDefaultDepartmentsAndRoutings(): Promise<void> {
    for (const item of DEFAULT_DEPARTMENT_SEED) {
      let dept = await departmentRepository.findByCode(item.code);
      if (!dept) {
        dept = await departmentRepository.create({
          name: item.name,
          code: item.code,
          description: item.description,
          contactEmail: item.contactEmail,
          slaHours: item.slaHours,
        });
      }
      await departmentRepository.upsertRouting({
        category: item.category,
        departmentId: dept._id,
        slaHours: item.slaHours,
        isActive: true,
      });
    }
  },

  async listDepartments() {
    return departmentRepository.findAll(false);
  },

  async createDepartment(
    input: {
      name: string;
      code: string;
      description?: string;
      contactEmail?: string;
      slaHours?: number;
    },
    admin: AuthenticatedUser,
    ipAddress?: string
  ) {
    const existing = await departmentRepository.findByCode(input.code);
    if (existing) {
      throw new ConflictError(`Department with code '${input.code}' already exists.`);
    }
    const dept = await departmentRepository.create(input);
    await workflowRepository.addAuditLog({
      actorId: new Types.ObjectId(admin.id),
      actorRole: admin.role,
      action: "DEPARTMENT_CREATED",
      resourceType: "Department",
      resourceId: String(dept._id),
      ipAddress,
    });
    return dept;
  },

  async listCategoryRoutings() {
    return departmentRepository.findAllRoutings();
  },

  async upsertCategoryRouting(
    input: { category: IssueCategory; departmentId: string; slaHours?: number; isActive?: boolean },
    admin: AuthenticatedUser,
    ipAddress?: string
  ) {
    const dept = await departmentRepository.findById(input.departmentId);
    if (!dept) {
      throw new NotFoundError("Target department not found.");
    }
    const routing = await departmentRepository.upsertRouting({
      category: input.category,
      departmentId: dept._id,
      slaHours: input.slaHours,
      isActive: input.isActive,
    });
    await workflowRepository.addAuditLog({
      actorId: new Types.ObjectId(admin.id),
      actorRole: admin.role,
      action: "CATEGORY_ROUTING_UPDATED",
      resourceType: "CategoryRouting",
      resourceId: String(routing._id),
      metadata: { category: input.category, departmentId: input.departmentId },
      ipAddress,
    });
    return routing;
  },

  async createDepartmentOfficer(
    input: {
      name: string;
      email: string;
      password: string;
      departmentId: string;
      designation?: string;
      employeeCode?: string;
    },
    admin: AuthenticatedUser,
    ipAddress?: string
  ) {
    const dept = await departmentRepository.findById(input.departmentId);
    if (!dept || !dept.isActive) {
      throw new NotFoundError("Active target department not found.");
    }

    const existing = await userRepository.findByEmailWithSecrets(input.email);
    if (existing) {
      throw new ConflictError("A user with this email already exists.");
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const user = await userRepository.createUser({
      name: input.name,
      email: input.email,
      passwordHash,
      role: ROLES.DEPARTMENT_OFFICER,
    });

    const officer = await userRepository.createOfficerProfile({
      userId: user._id,
      departmentId: dept._id,
      designation: input.designation,
      employeeCode: input.employeeCode,
    });

    await workflowRepository.addAuditLog({
      actorId: new Types.ObjectId(admin.id),
      actorRole: admin.role,
      action: "DEPARTMENT_OFFICER_CREATED",
      resourceType: "DepartmentOfficer",
      resourceId: String(officer._id),
      metadata: { departmentId: String(dept._id), officerEmail: user.email },
      ipAddress,
    });

    return {
      user: { id: String(user._id), name: user.name, email: user.email, role: user.role },
      officerProfile: officer,
    };
  },

  async listAllComplaints(query: ComplaintQueryFilter) {
    return complaintRepository.findPaginated(query);
  },

  async assignOrReassignComplaint(
    complaintId: string,
    input: {
      departmentId: string;
      category?: IssueCategory;
      priority?: Priority;
      assignedOfficerId?: string;
      reason: string;
    },
    admin: AuthenticatedUser,
    ipAddress?: string
  ) {
    const complaint = await complaintRepository.findById(complaintId);
    if (!complaint) {
      throw new NotFoundError("Complaint not found.");
    }

    const dept = await departmentRepository.findById(input.departmentId);
    if (!dept || !dept.isActive) {
      throw new NotFoundError("Active target department not found.");
    }

    const isReassignment = Boolean(complaint.departmentId);
    const prevStatus = complaint.status;
    const allowedNext = ALLOWED_STATUS_TRANSITIONS[prevStatus] || [];
    const targetStatus = allowedNext.includes("Assigned") ? "Assigned" : prevStatus;

    if (prevStatus === "Completed") {
      throw new BadRequestError("Completed complaints cannot be reassigned without reopening.");
    }

    await workflowRepository.deactivateAssignments(complaint._id);
    await workflowRepository.createAssignment({
      complaintId: complaint._id,
      departmentId: dept._id,
      assignedOfficerId: input.assignedOfficerId
        ? new Types.ObjectId(input.assignedOfficerId)
        : null,
      assignedBy: new Types.ObjectId(admin.id),
      assignmentType: isReassignment ? "reassignment" : "manual_admin",
      reason: input.reason,
    });

    const updated = await complaintRepository.updateById(complaint._id, {
      departmentId: dept._id,
      category: input.category ?? complaint.category,
      priority: input.priority ?? complaint.priority,
      assignedOfficerId: input.assignedOfficerId
        ? new Types.ObjectId(input.assignedOfficerId)
        : null,
      status: targetStatus,
      needsManualReview: false,
    });

    await workflowRepository.addStatusHistory({
      complaintId: complaint._id,
      fromStatus: prevStatus,
      toStatus: targetStatus,
      changedBy: new Types.ObjectId(admin.id),
      actorRole: admin.role,
      remarks: `${isReassignment ? "Reassigned" : "Assigned"} to ${dept.name}: ${input.reason}`,
    });

    const deptOfficers = await userRepository.findOfficersByDepartment(dept._id);
    await Promise.all(
      deptOfficers.map((officer) =>
        workflowRepository.createNotification({
          recipientId: officer.userId,
          complaintId: complaint._id,
          type: "COMPLAINT_ASSIGNED",
          title: `Complaint ${complaint.trackingId} assigned to ${dept.name}`,
          message: input.reason,
        })
      )
    );

    await workflowRepository.addAuditLog({
      actorId: new Types.ObjectId(admin.id),
      actorRole: admin.role,
      action: isReassignment ? "COMPLAINT_REASSIGNED" : "COMPLAINT_ASSIGNED",
      resourceType: "Complaint",
      resourceId: String(complaint._id),
      metadata: { departmentId: String(dept._id), reason: input.reason },
      ipAddress,
    });

    return updated;
  },

  async listCompletionProofs(query: {
    status?: "Pending" | "Verified" | "Rejected";
    page?: number;
    limit?: number;
  }) {
    return workflowRepository.listCompletionProofs(query);
  },

  async verifyCompletionProof(
    proofId: string,
    input: { decision: "approve" | "reject"; rejectionReason?: string },
    admin: AuthenticatedUser,
    ipAddress?: string
  ) {
    const proof = await workflowRepository.findCompletionProofById(proofId);
    if (!proof) {
      throw new NotFoundError("Completion proof not found.");
    }
    if (proof.verificationStatus !== "Pending") {
      throw new BadRequestError(
        `Completion proof has already been reviewed (${proof.verificationStatus}).`
      );
    }

    const complaint = await complaintRepository.findById(proof.complaintId);
    if (!complaint) {
      throw new NotFoundError("Associated complaint not found.");
    }

    const citizenObjId =
      typeof complaint.citizenId === "object" && "_id" in complaint.citizenId
        ? (complaint.citizenId as { _id: Types.ObjectId })._id
        : (complaint.citizenId as Types.ObjectId);
    const submitterObjId =
      typeof proof.submittedBy === "object" && "_id" in proof.submittedBy
        ? (proof.submittedBy as { _id: Types.ObjectId })._id
        : (proof.submittedBy as Types.ObjectId);

    const now = new Date();
    const prevStatus = complaint.status;

    if (input.decision === "approve") {
      const updatedProof = await workflowRepository.updateCompletionProofReview(proof._id, {
        verificationStatus: "Verified",
        reviewedBy: new Types.ObjectId(admin.id),
        rejectionReason: null,
        reviewedAt: now,
      });
      const updatedComplaint = await complaintRepository.updateById(complaint._id, {
        status: "Completed",
        completedAt: now,
      });

      await workflowRepository.addStatusHistory({
        complaintId: complaint._id,
        fromStatus: prevStatus,
        toStatus: "Completed",
        changedBy: new Types.ObjectId(admin.id),
        actorRole: admin.role,
        remarks: "Completion evidence verified and approved by administrator.",
      });

      await Promise.all([
        workflowRepository.createNotification({
          recipientId: citizenObjId,
          complaintId: complaint._id,
          type: "COMPLETION_APPROVED",
          title: `Complaint ${complaint.trackingId} marked Completed`,
          message: "Completion evidence has been verified. You may reopen if the issue persists.",
        }),
        workflowRepository.createNotification({
          recipientId: submitterObjId,
          complaintId: complaint._id,
          type: "COMPLETION_APPROVED",
          title: `Completion proof approved for ${complaint.trackingId}`,
          message: "Administrator approved your completion evidence.",
        }),
      ]);

      await workflowRepository.addAuditLog({
        actorId: new Types.ObjectId(admin.id),
        actorRole: admin.role,
        action: "COMPLETION_PROOF_APPROVED",
        resourceType: "CompletionProof",
        resourceId: String(proof._id),
        metadata: { complaintId: String(complaint._id) },
        ipAddress,
      });

      return { completionProof: updatedProof, complaint: updatedComplaint };
    }

    const reason = (input.rejectionReason || "").trim();
    if (reason.length < 5) {
      throw new BadRequestError(
        "A rejection reason of at least 5 characters is mandatory when rejecting completion proof."
      );
    }

    const updatedProof = await workflowRepository.updateCompletionProofReview(proof._id, {
      verificationStatus: "Rejected",
      reviewedBy: new Types.ObjectId(admin.id),
      rejectionReason: reason,
      reviewedAt: now,
    });
    const updatedComplaint = await complaintRepository.updateById(complaint._id, {
      status: "In Progress",
      resolvedAt: null,
    });

    await workflowRepository.addStatusHistory({
      complaintId: complaint._id,
      fromStatus: prevStatus,
      toStatus: "In Progress",
      changedBy: new Types.ObjectId(admin.id),
      actorRole: admin.role,
      remarks: `Completion proof rejected: ${reason}`,
    });

    const deptOfficers = await userRepository.findOfficersByDepartment(proof.departmentId);
    await Promise.all([
      ...deptOfficers.map((off) =>
        workflowRepository.createNotification({
          recipientId: off.userId,
          complaintId: complaint._id,
          type: "COMPLETION_REJECTED",
          title: `Completion proof rejected for ${complaint.trackingId}`,
          message: `Reason: ${reason}. Please address and resubmit evidence.`,
        })
      ),
      workflowRepository.createNotification({
        recipientId: citizenObjId,
        complaintId: complaint._id,
        type: "COMPLETION_REJECTED",
        title: `Update on complaint ${complaint.trackingId}`,
        message: "Submitted resolution was returned to In Progress for further work.",
      }),
    ]);

    await workflowRepository.addAuditLog({
      actorId: new Types.ObjectId(admin.id),
      actorRole: admin.role,
      action: "COMPLETION_PROOF_REJECTED",
      resourceType: "CompletionProof",
      resourceId: String(proof._id),
      metadata: { complaintId: String(complaint._id), rejectionReason: reason },
      ipAddress,
    });

    return { completionProof: updatedProof, complaint: updatedComplaint };
  },

  async updateDepartment(
    departmentId: string,
    patch: Partial<{ name: string; description: string; contactEmail: string; slaHours: number; isActive: boolean }>,
    admin: AuthenticatedUser,
    ipAddress?: string
  ) {
    if (Object.keys(patch).length === 0) {
      throw new BadRequestError("At least one field must be provided to update a department.");
    }
    const updated = await departmentRepository.update(departmentId, patch);
    if (!updated) {
      throw new NotFoundError("Department not found.");
    }
    await workflowRepository.addAuditLog({
      actorId: new Types.ObjectId(admin.id),
      actorRole: admin.role,
      action: "DEPARTMENT_UPDATED",
      resourceType: "Department",
      resourceId: String(updated._id),
      metadata: { patch },
      ipAddress,
    });
    return updated;
  },

  async listOfficers() {
    return userRepository.listAllOfficers();
  },

  async updateOfficer(
    officerId: string,
    input: {
      departmentId?: string;
      designation?: string;
      isAvailable?: boolean;
      isActive?: boolean;
    },
    admin: AuthenticatedUser,
    ipAddress?: string
  ) {
    const existing = await userRepository.findOfficerById(officerId);
    if (!existing) {
      throw new NotFoundError("Department officer profile not found.");
    }

    const officerPatch: Partial<{ departmentId: Types.ObjectId; designation: string; isAvailable: boolean }> = {};
    if (input.departmentId) {
      const dept = await departmentRepository.findById(input.departmentId);
      if (!dept || !dept.isActive) {
        throw new NotFoundError("Active target department not found.");
      }
      officerPatch.departmentId = dept._id;
    }
    if (input.designation !== undefined) {
      officerPatch.designation = input.designation;
    }
    if (input.isAvailable !== undefined) {
      officerPatch.isAvailable = input.isAvailable;
    }

    if (typeof input.isActive === "boolean") {
      await userRepository.setUserActive(existing.userId, input.isActive);
      if (!input.isActive && input.isAvailable === undefined) {
        officerPatch.isAvailable = false;
      }
    }

    const updatedOfficer =
      Object.keys(officerPatch).length > 0
        ? await userRepository.updateOfficer(officerId, officerPatch)
        : await userRepository.updateOfficer(officerId, {});

    await workflowRepository.addAuditLog({
      actorId: new Types.ObjectId(admin.id),
      actorRole: admin.role,
      action: "DEPARTMENT_OFFICER_UPDATED",
      resourceType: "DepartmentOfficer",
      resourceId: String(existing._id),
      metadata: { input },
      ipAddress,
    });

    return updatedOfficer;
  },

  async listDuplicateGroups(query: {
    status?: "Flagged" | "Linked" | "Confirmed" | "Dismissed";
    page?: number;
    limit?: number;
  }) {
    return workflowRepository.listDuplicateGroups(query);
  },

  async reviewDuplicateGroup(
    groupId: string,
    input: { decision: "confirm" | "dismiss"; notes?: string },
    admin: AuthenticatedUser,
    ipAddress?: string
  ) {
    const group = await workflowRepository.findDuplicateGroupById(groupId);
    if (!group) {
      throw new NotFoundError("Duplicate complaint group not found.");
    }

    const adminObjectId = new Types.ObjectId(admin.id);
    const nonPrimaryMembers = group.memberComplaintIds.filter(
      (id) => String(id) !== String(group.primaryComplaintId)
    );

    if (input.decision === "confirm") {
      await Promise.all(
        nonPrimaryMembers.map((memberId) =>
          complaintRepository.updateById(memberId, {
            isDuplicateLinked: true,
            linkedParentComplaintId: group.primaryComplaintId,
          })
        )
      );
      const updatedGroup = await workflowRepository.updateDuplicateGroup(groupId, {
        status: "Confirmed",
        reviewedBy: adminObjectId,
        notes: input.notes,
      });

      await workflowRepository.addAuditLog({
        actorId: adminObjectId,
        actorRole: admin.role,
        action: "DUPLICATE_GROUP_CONFIRMED",
        resourceType: "DuplicateComplaintGroup",
        resourceId: String(group._id),
        metadata: {
          primaryComplaintId: String(group.primaryComplaintId),
          linkedMemberIds: nonPrimaryMembers.map((id) => String(id)),
          notes: input.notes,
        },
        ipAddress,
      });

      return updatedGroup;
    }

    await Promise.all(
      nonPrimaryMembers.map((memberId) =>
        complaintRepository.updateById(memberId, {
          isDuplicateLinked: false,
          linkedParentComplaintId: null,
        })
      )
    );
    const updatedGroup = await workflowRepository.updateDuplicateGroup(groupId, {
      status: "Dismissed",
      reviewedBy: adminObjectId,
      notes: input.notes,
    });

    await workflowRepository.addAuditLog({
      actorId: adminObjectId,
      actorRole: admin.role,
      action: "DUPLICATE_GROUP_DISMISSED",
      resourceType: "DuplicateComplaintGroup",
      resourceId: String(group._id),
      metadata: {
        primaryComplaintId: String(group.primaryComplaintId),
        unlinkedMemberIds: nonPrimaryMembers.map((id) => String(id)),
        notes: input.notes,
      },
      ipAddress,
    });

    return updatedGroup;
  },

  async listAuditLogs(query: {
    action?: string;
    resourceType?: string;
    page?: number;
    limit?: number;
  }) {
    return workflowRepository.listAuditLogs(query);
  },

  async listCitizens(query: {
    search?: string;
    isActive?: boolean;
    page?: number;
    limit?: number;
  }) {
    return userRepository.listCitizensPaginated(query);
  },

  async getCitizenDetail(citizenId: string) {
    const detail = await userRepository.findCitizenDetailByUserId(citizenId);
    if (!detail) {
      throw new NotFoundError("Citizen account not found.");
    }
    return detail;
  },

  async updateCitizenStatus(
    citizenId: string,
    input: { isActive: boolean; reason?: string },
    admin: AuthenticatedUser,
    ipAddress?: string
  ) {
    const detail = await userRepository.findCitizenDetailByUserId(citizenId);
    if (!detail) {
      throw new NotFoundError("Citizen account not found.");
    }

    const updated = await userRepository.setUserActive(citizenId, input.isActive);
    if (!updated) {
      throw new NotFoundError("Citizen account not found.");
    }

    await workflowRepository.addAuditLog({
      actorId: new Types.ObjectId(admin.id),
      actorRole: admin.role,
      action: input.isActive ? "CITIZEN_ACTIVATED" : "CITIZEN_DEACTIVATED",
      resourceType: "User",
      resourceId: String(updated._id),
      metadata: {
        email: updated.email,
        isActive: input.isActive,
        reason: input.reason || null,
      },
      ipAddress,
    });

    return {
      _id: updated._id,
      name: updated.name,
      email: updated.email,
      isActive: updated.isActive,
    };
  },
};
