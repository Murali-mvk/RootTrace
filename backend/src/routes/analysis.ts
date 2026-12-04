import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { analyzeInvestigation } from "../services/analysis.service.js";
import { OpenRouterError } from "../services/openrouter.service.js";
import { createVerificationChecks } from "../services/verification.service.js";
import { logActivity } from "../services/activity.service.js";

const router = Router();

function getParam(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? raw[0] ?? "" : raw ?? "";
}

// POST /api/investigations/:id/analyze
router.post("/:id/analyze", requireAuth, async (req, res, next) => {
  try {
    const investigationId = getParam(req.params.id);
    const userId = req.user!.id;
    const persistSuggestions = req.body?.save !== false;

    const { data: investigation, error: invError } = await req.supabase!
      .from("investigations")
      .select("*")
      .eq("id", investigationId)
      .eq("user_id", userId)
      .maybeSingle();

    if (invError || !investigation) {
      return res.status(404).json({
        success: false,
        message: "Investigation not found.",
      });
    }

    const { data: evidence, error: evError } = await req.supabase!
      .from("evidence")
      .select("*")
      .eq("investigation_id", investigationId)
      .order("created_at", { ascending: true });

    if (evError) {
      return res.status(500).json({
        success: false,
        message: evError.message,
      });
    }

    if (!evidence || evidence.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please add evidence before requesting AI analysis.",
      });
    }

    const analysis = await analyzeInvestigation(investigation, evidence);

    if (persistSuggestions) {
      await req.supabase!
        .from("investigations")
        .update({
          root_cause: analysis.rootCause,
          analysis,
          updated_at: new Date().toISOString(),
        })
        .eq("id", investigationId)
        .eq("user_id", userId);

      // Save possible causes if none exist yet for this investigation
      if (analysis.possibleCauses && analysis.possibleCauses.length > 0) {
        const { count } = await req.supabase!
          .from("possible_causes")
          .select("id", { count: "exact", head: true })
          .eq("investigation_id", investigationId);

        if ((count ?? 0) === 0) {
          await req.supabase!.from("possible_causes").insert(
            analysis.possibleCauses.map((cause, idx) => ({
              investigation_id: investigationId,
              user_id: userId,
              title: cause.title,
              explanation: cause.explanation,
              confidence: cause.confidence,
              rank: cause.rank ?? idx + 1,
              is_root_cause: cause.isRootCause ?? idx === 0,
            }))
          );
        }
      }

      // Save suggested solutions if none exist yet
      if (analysis.fixes && analysis.fixes.length > 0) {
        const { count: solCount } = await req.supabase!
          .from("solutions")
          .select("id", { count: "exact", head: true })
          .eq("investigation_id", investigationId);

        if ((solCount ?? 0) === 0) {
          await req.supabase!.from("solutions").insert(
            analysis.fixes.map((fix) => ({
              investigation_id: investigationId,
              user_id: userId,
              title: fix.title,
              description:
                fix.commands && fix.commands.length > 0
                  ? `${fix.description}\n\nCommands:\n${fix.commands.join("\n")}`
                  : fix.description,
              status: "suggested",
            }))
          );
        }
      }

      // Save entities & relationships if none exist yet
      if (analysis.entities && analysis.entities.length > 0) {
        const { count: entCount } = await req.supabase!
          .from("entities")
          .select("id", { count: "exact", head: true })
          .eq("investigation_id", investigationId);

        if ((entCount ?? 0) === 0) {
          const { data: insertedEntities } = await req.supabase!
            .from("entities")
            .insert(
              analysis.entities.map((ent) => ({
                investigation_id: investigationId,
                user_id: userId,
                name: ent.name,
                entity_type: ent.entityType,
                description: ent.description,
                confidence: ent.confidence ?? null,
                is_ai_generated: true,
              }))
            )
            .select("id, name");

          if (
            insertedEntities &&
            insertedEntities.length > 0 &&
            analysis.relationships &&
            analysis.relationships.length > 0
          ) {
            const byName = new Map(
              insertedEntities.map((e) => [
                String(e.name).toLowerCase(),
                String(e.id),
              ])
            );
            const relRows = analysis.relationships
              .map((rel) => {
                const sourceId = byName.get(rel.sourceName.toLowerCase());
                const targetId = byName.get(rel.targetName.toLowerCase());
                if (!sourceId || !targetId) return null;
                return {
                  investigation_id: investigationId,
                  user_id: userId,
                  source_entity_id: sourceId,
                  target_entity_id: targetId,
                  relationship_type: rel.relationshipType,
                  description: rel.description,
                  confidence: rel.confidence ?? null,
                  is_ai_generated: true,
                };
              })
              .filter((row): row is NonNullable<typeof row> => row !== null);

            if (relRows.length > 0) {
              await req.supabase!.from("entity_relationships").insert(relRows);
            }
          }
        }
      }
    }

    const verificationChecks = persistSuggestions
      ? await createVerificationChecks(
          req.supabase!,
          investigationId,
          userId,
          analysis
        )
      : [];

    await logActivity(req.supabase!, userId, "analysis.completed", investigationId, {
      model: analysis.modelUsed,
      confidence: analysis.confidence,
    });

    return res.status(200).json({
      success: true,
      message: "Root cause analysis completed successfully.",
      analysis,
      verificationChecks,
    });
  } catch (error) {
    if (error instanceof OpenRouterError) {
      return res.status(error.status).json({
        success: false,
        code: error.code,
        message: error.message,
      });
    }
    return next(error);
  }
});

export default router;
