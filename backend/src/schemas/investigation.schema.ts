import { z } from "zod";

export const createInvestigationSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Title is required")
    .max(150, "Title cannot exceed 150 characters"),
  category: z.string().trim().min(1).max(50).optional().default("Application error"),
  severity: z.string().trim().min(1).max(30).optional().default("Medium"),
  language: z.string().trim().min(1).max(50).optional().default("Not specified"),
  environment: z.string().trim().min(1).max(100).optional().default("Not specified"),
  description: z
    .string()
    .trim()
    .min(1, "Description is required")
    .max(20000),
  tags: z.array(z.string().trim().min(1).max(30)).max(20).optional().default([]),
});

export const updateInvestigationSchema = z
  .object({
    title: z.string().trim().min(1).max(150).optional(),
    category: z.string().trim().min(1).max(50).optional(),
    severity: z.string().trim().min(1).max(30).optional(),
    language: z.string().trim().min(1).max(50).optional(),
    environment: z.string().trim().min(1).max(100).optional(),
    description: z.string().trim().max(20000).optional(),
    tags: z.array(z.string().trim().min(1).max(30)).max(20).optional(),
    status: z
      .enum(["active", "resolved", "archived", "Active", "Resolved", "Archived"])
      .optional(),
    rootCause: z.string().trim().max(5000).optional(),
    root_cause: z.string().trim().max(5000).optional(),
  })
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one field must be provided for an update"
  );

export const investigationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  status: z
    .enum(["active", "resolved", "archived", "Active", "Resolved", "Archived"])
    .optional(),
  severity: z.string().trim().min(1).max(30).optional(),
  category: z.string().trim().min(1).max(50).optional(),
  search: z.string().trim().max(100).optional(),
});
