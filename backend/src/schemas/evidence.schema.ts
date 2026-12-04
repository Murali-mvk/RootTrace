import { z } from "zod";

export const createEvidenceSchema = z.object({
  kind: z
    .enum([
      "screenshot",
      "code",
      "terminal",
      "log",
      "configuration",
      "other",
      "command",
      "config",
    ])
    .optional(),
  evidence_type: z
    .enum(["screenshot", "code", "terminal", "log", "configuration", "other"])
    .optional(),
  title: z
    .string()
    .trim()
    .min(1, "Evidence title is required")
    .max(150, "Title cannot exceed 150 characters"),
  content: z
    .string()
    .max(100000, "Evidence content cannot exceed 100000 characters")
    .optional()
    .default(""),
});

export const updateEvidenceSchema = z
  .object({
    kind: z
      .enum([
        "screenshot",
        "code",
        "terminal",
        "log",
        "configuration",
        "other",
        "command",
        "config",
      ])
      .optional(),
    evidence_type: z
      .enum(["screenshot", "code", "terminal", "log", "configuration", "other"])
      .optional(),
    title: z.string().trim().min(1).max(150).optional(),
    content: z.string().max(100000).optional(),
  })
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one field must be provided for an update"
  );

export function normalizeEvidenceType(
  raw?: string
): "screenshot" | "code" | "terminal" | "log" | "configuration" | "other" {
  switch (raw?.toLowerCase()) {
    case "screenshot":
      return "screenshot";
    case "code":
    case "code snippet":
      return "code";
    case "terminal":
    case "command":
    case "terminal output":
      return "terminal";
    case "log":
    case "error log":
      return "log";
    case "configuration":
    case "config":
      return "configuration";
    default:
      return "other";
  }
}
