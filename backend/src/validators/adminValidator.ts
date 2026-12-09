import { z } from "zod";
import { ISSUE_CATEGORIES, PRIORITIES } from "../constants/civic";

const objectIdRegex = /^[a-f0-9]{24}$/i;

export const createDepartmentSchema = z.object({
  body: z.object({
    name: z.string().trim().min(3).max(120),
    code: z.string().trim().min(2).max(40).toUpperCase(),
    description: z.string().trim().max(500).optional(),
    contactEmail: z.string().trim().email().optional(),
    slaHours: z.coerce.number().int().min(1).max(720).optional().default(48),
  }),
});

export const createOfficerSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().toLowerCase(),
    password: z
      .string()
      .min(8)
      .regex(/[A-Z]/)
      .regex(/[a-z]/)
      .regex(/[0-9]/),
    departmentId: z.string().regex(objectIdRegex, "Invalid departmentId"),
    designation: z.string().trim().max(100).optional().default("Department Officer"),
    employeeCode: z.string().trim().max(40).optional(),
  }),
});

export const upsertRoutingSchema = z.object({
  body: z.object({
    category: z.enum(ISSUE_CATEGORIES),
    departmentId: z.string().regex(objectIdRegex, "Invalid departmentId"),
    slaHours: z.coerce.number().int().min(1).max(720).optional().default(48),
    isActive: z.boolean().optional().default(true),
  }),
});

export const assignComplaintSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, "Invalid complaint ID"),
  }),
  body: z.object({
    departmentId: z.string().regex(objectIdRegex, "Invalid departmentId"),
    category: z.enum(ISSUE_CATEGORIES).optional(),
    priority: z.enum(PRIORITIES).optional(),
    assignedOfficerId: z.string().regex(objectIdRegex).optional(),
    reason: z.string().trim().min(3).max(500),
  }),
});

export const listProofsQuerySchema = z.object({
  query: z.object({
    status: z.enum(["Pending", "Verified", "Rejected"]).optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().max(100).optional(),
  }),
});

export const verifyCompletionProofSchema = z.object({
  params: z.object({
    proofId: z.string().regex(objectIdRegex, "Invalid completion proof ID"),
  }),
  body: z
    .object({
      decision: z.enum(["approve", "reject"]),
      rejectionReason: z.string().trim().max(1000).optional(),
    })
    .superRefine((val, ctx) => {
      if (val.decision === "reject") {
        if (!val.rejectionReason || val.rejectionReason.trim().length < 5) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["rejectionReason"],
            message: "Rejection reason of at least 5 characters is mandatory when rejecting completion proof.",
          });
        }
      }
    }),
});

export const updateDepartmentSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, "Invalid department ID"),
  }),
  body: z.object({
    name: z.string().trim().min(3).max(120).optional(),
    description: z.string().trim().max(500).optional(),
    contactEmail: z.string().trim().email().optional(),
    slaHours: z.coerce.number().int().min(1).max(720).optional(),
    isActive: z.boolean().optional(),
  }),
});

export const updateOfficerSchema = z.object({
  params: z.object({
    officerId: z.string().regex(objectIdRegex, "Invalid officer profile ID"),
  }),
  body: z.object({
    departmentId: z.string().regex(objectIdRegex, "Invalid departmentId").optional(),
    designation: z.string().trim().min(2).max(100).optional(),
    isAvailable: z.boolean().optional(),
    isActive: z.boolean().optional(),
  }),
});

export const listDuplicatesQuerySchema = z.object({
  query: z.object({
    status: z.enum(["Flagged", "Linked", "Confirmed", "Dismissed"]).optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().max(100).optional(),
  }),
});

export const reviewDuplicateSchema = z.object({
  params: z.object({
    groupId: z.string().regex(objectIdRegex, "Invalid duplicate group ID"),
  }),
  body: z.object({
    decision: z.enum(["confirm", "dismiss"]),
    notes: z.string().trim().max(1000).optional(),
  }),
});

export const listAuditLogsQuerySchema = z.object({
  query: z.object({
    action: z.string().trim().max(100).optional(),
    resourceType: z.string().trim().max(60).optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().max(100).optional(),
  }),
});

export const listCitizensQuerySchema = z.object({
  query: z.object({
    search: z.string().trim().max(100).optional(),
    isActive: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().max(100).optional(),
  }),
});

export const citizenIdParamSchema = z.object({
  params: z.object({
    citizenId: z.string().regex(objectIdRegex, "Invalid citizen ID"),
  }),
});

export const updateCitizenStatusSchema = z.object({
  params: z.object({
    citizenId: z.string().regex(objectIdRegex, "Invalid citizen ID"),
  }),
  body: z.object({
    isActive: z.boolean(),
    reason: z.string().trim().min(3, "Reason must be at least 3 characters").max(500).optional(),
  }),
});
