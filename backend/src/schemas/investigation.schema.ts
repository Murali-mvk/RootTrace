
import { z } from "zod";

// ==========================================
// CREATE INVESTIGATION
// ==========================================

export const createInvestigationSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Title must contain at least 3 characters")
    .max(100, "Title cannot exceed 100 characters"),

  category: z
    .string()
    .trim()
    .min(1, "Category is required")
    .max(50),

  severity: z
    .string()
    .trim()
    .min(1, "Severity is required")
    .max(30),

  language: z
    .string()
    .trim()
    .min(1, "Programming language is required")
    .max(50),

  environment: z
    .string()
    .trim()
    .min(1, "Environment is required")
    .max(100),

  description: z
    .string()
    .trim()
    .min(1, "Description is required")
    .max(10000),

  tags: z
    .array(z.string().trim().min(1).max(30))
    .max(20)
    .optional()
    .default([]),
});

// ==========================================
// UPDATE INVESTIGATION
// ==========================================

export const updateInvestigationSchema = z
  .object({
    title: z.string().trim().min(3).max(100).optional(),

    category: z.string().trim().min(1).max(50).optional(),

    severity: z.string().trim().min(1).max(30).optional(),

    language: z.string().trim().min(1).max(50).optional(),

    environment: z.string().trim().min(1).max(100).optional(),

    description: z.string().trim().min(1).max(10000).optional(),

    tags: z.array(z.string().trim().min(1).max(30)).max(20).optional(),

    status: z.enum(["Active", "Resolved"]).optional(),
  })
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one field must be provided for an update"
  );

// ==========================================
// FILTER AND PAGINATION
// ==========================================

export const investigationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(50).default(10),

  status: z.enum(["Active", "Resolved"]).optional(),

  severity: z.string().trim().min(1).max(30).optional(),

  category: z.string().trim().min(1).max(50).optional(),

  search: z.string().trim().max(100).optional(),
});
