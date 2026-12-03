
import { z } from "zod";

export const analysisResultSchema = z.object({
  summary: z.string(),

  rootCause: z.string(),

  confidence: z.number().min(0).max(100),

  reasoning: z.array(z.string()),

  evidenceUsed: z.array(z.string()),

  fixes: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
      commands: z.array(z.string()),
    })
  ),

  verificationSteps: z.array(z.string()),

  limitations: z.array(z.string()),
});

export type AnalysisResult = z.infer<
  typeof analysisResultSchema
>;
