import { z } from "zod";

export const listNotificationsSchema = z.object({
  query: z.object({
    unreadOnly: z
      .enum(["true", "false"])
      .transform((v) => v === "true")
      .optional(),
    type: z.string().trim().max(60).optional(),
    dateFrom: z.string().trim().max(30).optional(),
    dateTo: z.string().trim().max(30).optional(),
    page: z.coerce.number().int().positive().optional(),
    limit: z.coerce.number().int().positive().max(100).optional(),
  }),
});

export const markNotificationReadSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid notification ID"),
  }),
});
