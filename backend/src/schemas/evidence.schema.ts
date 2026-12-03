
import { z } from "zod";

export const createEvidenceSchema = z.object({
  kind: z.enum([
    "code",
    "command",
    "log",
    "config",
    "other",
  ]),

  title: z
    .string()
    .trim()
    .min(1, "Evidence title is required")
    .max(120, "Title cannot exceed 120 characters"),

  content: z
    .string()
    .trim()
    .min(1, "Evidence content is required")
    .max(50000, "Evidence content cannot exceed 50000 characters"),
});
