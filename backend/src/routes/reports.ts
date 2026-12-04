import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth.js";
import { getVerificationChecks } from "../services/verification.service.js";
import { logActivity } from "../services/activity.service.js";

const router = Router();

const reportBodySchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  summary: z.string().trim().max(10000).optional(),
  content: z.record(z.string(), z.unknown()).optional(),
});

function getParam(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? raw[0] ?? "" : raw ?? "";
}

// GET /api/investigations/:id/reports
router.get("/:id/reports", requireAuth, async (req, res, next) => {
  try {
    const investigationId = getParam(req.params.id);
    const { data, error } = await req.supabase!
      .from("reports")
      .select("*")
      .eq("investigation_id", investigationId)
      .eq("user_id", req.user!.id)
      .order("created_at", { ascending: false });

    if (error) {
      return res.status(500).json({ success: false, message: error.message });
    }

    return res.status(200).json({ success: true, reports: data ?? [] });
  } catch (error) {
    return next(error);
  }
});

// POST /api/investigations/:id/reports/generate
router.post("/:id/reports/generate", requireAuth, async (req, res, next) => {
  try {
    const investigationId = getParam(req.params.id);
    const userId = req.user!.id;

    const { data: investigation, error: invErr } = await req.supabase!
      .from("investigations")
      .select("*")
      .eq("id", investigationId)
      .eq("user_id", userId)
      .maybeSingle();

    if (invErr || !investigation) {
      return res.status(404).json({
        success: false,
        message: "Investigation not found.",
      });
    }

    const [
      evidenceRes,
      causesRes,
      solutionsRes,
      entitiesRes,
      relsRes,
      verificationSteps,
    ] = await Promise.all([
      req.supabase!
        .from("evidence")
        .select("id, title, evidence_type, content, file_path, created_at")
        .eq("investigation_id", investigationId),
      req.supabase!
        .from("possible_causes")
        .select("*")
        .eq("investigation_id", investigationId)
        .order("rank", { ascending: true }),
      req.supabase!
        .from("solutions")
        .select("*")
        .eq("investigation_id", investigationId),
      req.supabase!
        .from("entities")
        .select("*")
        .eq("investigation_id", investigationId),
      req.supabase!
        .from("entity_relationships")
        .select("*")
        .eq("investigation_id", investigationId),
      getVerificationChecks(req.supabase!, investigationId),
    ]);

    const evidence = evidenceRes.data ?? [];
    const causes = causesRes.data ?? [];
    const solutions = solutionsRes.data ?? [];
    const entities = entitiesRes.data ?? [];
    const relationships = relsRes.data ?? [];

    const hasAiContent =
      Boolean(investigation.analysis) ||
      entities.some((e) => e.is_ai_generated) ||
      relationships.some((r) => r.is_ai_generated);

    const reportContent = {
      investigationTitle: investigation.title,
      investigationCode: investigation.code,
      status: investigation.status,
      severity: investigation.severity,
      category: investigation.category,
      description: investigation.description || "",
      rootCause: investigation.root_cause || "Not identified yet",
      evidenceSummary: evidence.map((e) => ({
        id: e.id,
        title: e.title,
        type: e.evidence_type,
        hasFile: Boolean(e.file_path),
      })),
      entities,
      relationships,
      possibleCauses: causes,
      solutions,
      verificationSteps,
      findings: {
        verifiedFacts: [
          `Investigation status: ${investigation.status}`,
          `Evidence items collected: ${evidence.length}`,
          `Verification steps completed: ${
            verificationSteps.filter((v) => v.is_completed).length
          }/${verificationSteps.length}`,
        ],
        aiSuggestions: investigation.analysis ?? null,
      },
      limitations: [
        ...(evidence.length === 0
          ? ["No evidence items have been attached to this investigation."]
          : []),
        ...(investigation.status !== "resolved"
          ? ["Investigation is not yet marked resolved."]
          : []),
        ...(hasAiContent
          ? [
              "AI-generated hypotheses and entity suggestions should be independently verified against primary evidence.",
            ]
          : []),
      ],
      sourceReferences: evidence.map((e) => ({
        id: e.id,
        title: e.title,
        filePath: e.file_path ?? null,
      })),
    };

    const title = `${investigation.title} — Investigation Report`;
    const summary = `Status: ${investigation.status}. Collected ${evidence.length} evidence item(s), ${causes.length} possible cause(s), and ${solutions.length} solution(s).`;

    const { data: report, error: saveErr } = await req.supabase!
      .from("reports")
      .insert({
        investigation_id: investigationId,
        user_id: userId,
        title,
        summary,
        content: reportContent,
        is_ai_generated: hasAiContent,
      })
      .select("*")
      .single();

    if (saveErr || !report) {
      return res.status(400).json({
        success: false,
        message: saveErr?.message || "Failed to generate report.",
      });
    }

    await logActivity(req.supabase!, userId, "report.generated", investigationId, {
      reportId: report.id,
    });

    return res.status(201).json({
      success: true,
      report,
    });
  } catch (error) {
    return next(error);
  }
});

// PATCH /api/investigations/:id/reports/:reportId
router.patch("/:id/reports/:reportId", requireAuth, async (req, res, next) => {
  try {
    const parsed = reportBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid report update.",
      });
    }

    const investigationId = getParam(req.params.id);
    const reportId = getParam(req.params.reportId);

    const { data: report, error } = await req.supabase!
      .from("reports")
      .update({
        ...parsed.data,
        updated_at: new Date().toISOString(),
      })
      .eq("id", reportId)
      .eq("investigation_id", investigationId)
      .eq("user_id", req.user!.id)
      .select("*")
      .maybeSingle();

    if (error || !report) {
      return res.status(404).json({
        success: false,
        message: error?.message || "Report not found.",
      });
    }

    return res.status(200).json({ success: true, report });
  } catch (error) {
    return next(error);
  }
});

// DELETE /api/investigations/:id/reports/:reportId
router.delete(
  "/:id/reports/:reportId",
  requireAuth,
  async (req, res, next) => {
    try {
      const investigationId = getParam(req.params.id);
      const reportId = getParam(req.params.reportId);

      const { error } = await req.supabase!
        .from("reports")
        .delete()
        .eq("id", reportId)
        .eq("investigation_id", investigationId)
        .eq("user_id", req.user!.id);

      if (error) {
        return res.status(400).json({ success: false, message: error.message });
      }

      return res.status(200).json({ success: true });
    } catch (error) {
      return next(error);
    }
  }
);

export default router;

