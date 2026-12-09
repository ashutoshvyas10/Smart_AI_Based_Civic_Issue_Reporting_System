import { z } from "zod";
import { COMPLAINT_STATUSES, ISSUE_CATEGORIES, PRIORITIES } from "../constants/civic";

export const createComplaintSchema = z.object({
  body: z.object({
    title: z.string().trim().min(5, "Title must be at least 5 characters").max(180),
    description: z.string().trim().min(10, "Description must be at least 10 characters").max(3000),
    latitude: z.coerce.number().min(-90).max(90),
    longitude: z.coerce.number().min(-180).max(180),
    address: z.string().trim().min(3, "Address is required").max(400),
    landmark: z.string().trim().max(200).optional(),
    linkToDuplicateId: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid parent complaint ID").optional(),
  }),
});

export const listComplaintsQuerySchema = z.object({
  query: z.object({
    status: z.enum(COMPLAINT_STATUSES).optional(),
    priority: z.enum(PRIORITIES).optional(),
    category: z.enum(ISSUE_CATEGORIES).optional(),
    departmentId: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid departmentId").optional(),
    search: z.string().trim().max(100).optional(),
    sortBy: z.enum(["createdAt", "priority", "status"]).optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
    needsManualReview: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().max(200).optional(),
  }),
});

export const updateOfficerStatusSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid complaint ID"),
  }),
  body: z.object({
    status: z.enum(["Acknowledged", "In Progress"]),
    remarks: z.string().trim().min(3).max(1000).optional(),
  }),
});

export const submitCompletionProofSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid complaint ID"),
  }),
  body: z.object({
    description: z.string().trim().min(10, "Completion description must be at least 10 characters").max(2000),
  }),
});

export const reopenComplaintSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid complaint ID"),
  }),
  body: z.object({
    reason: z.string().trim().min(10, "Reopen reason must be at least 10 characters").max(1000),
  }),
});
