import { z } from "zod";

export const analysisResultSchema = z.object({
  summary: z.string(),
  rootCause: z.string(),
  confidence: z.number().min(0).max(100),
  reasoning: z.array(z.string()).default([]),
  evidenceUsed: z.array(z.string()).default([]),
  possibleCauses: z
    .array(
      z.object({
        title: z.string(),
        explanation: z.string().default(""),
        confidence: z.number().min(0).max(100).default(50),
        rank: z.number().int().min(1).default(1),
        isRootCause: z.boolean().default(false),
      })
    )
    .optional()
    .default([]),
  entities: z
    .array(
      z.object({
        name: z.string(),
        entityType: z
          .enum([
            "person",
            "organization",
            "location",
            "event",
            "document",
            "system",
            "other",
          ])
          .default("other"),
        description: z.string().default(""),
        confidence: z.number().min(0).max(100).optional(),
      })
    )
    .optional()
    .default([]),
  relationships: z
    .array(
      z.object({
        sourceName: z.string(),
        targetName: z.string(),
        relationshipType: z.string(),
        description: z.string().default(""),
        confidence: z.number().min(0).max(100).optional(),
      })
    )
    .optional()
    .default([]),
  fixes: z
    .array(
      z.object({
        title: z.string(),
        description: z.string(),
        commands: z.array(z.string()).default([]),
      })
    )
    .default([]),
  verificationSteps: z.array(z.string()).default([]),
  limitations: z.array(z.string()).default([]),
  isAiGenerated: z.boolean().optional().default(true),
  modelUsed: z.string().optional(),
});

export type AnalysisResult = z.infer<typeof analysisResultSchema>;
