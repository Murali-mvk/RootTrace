import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();

const createEntitySchema = z.object({
  name: z.string().trim().min(1).max(120),
  entity_type: z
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
  description: z.string().trim().max(2000).optional().default(""),
  confidence: z.number().min(0).max(100).optional().nullable(),
  is_ai_generated: z.boolean().optional().default(false),
  evidence_ids: z.array(z.string().uuid()).optional().default([]),
});

const createRelationshipSchema = z.object({
  source_entity_id: z.string().uuid(),
  target_entity_id: z.string().uuid(),
  relationship_type: z.string().trim().min(1).max(80),
  description: z.string().trim().max(2000).optional().default(""),
  confidence: z.number().min(0).max(100).optional().nullable(),
  is_ai_generated: z.boolean().optional().default(false),
  evidence_ids: z.array(z.string().uuid()).optional().default([]),
});

function getParam(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? raw[0] ?? "" : raw ?? "";
}

// GET /api/investigations/:id/explorer
router.get("/:id/explorer", requireAuth, async (req, res, next) => {
  try {
    const investigationId = getParam(req.params.id);
    const userId = req.user!.id;

    const { data: inv } = await req.supabase!
      .from("investigations")
      .select("id")
      .eq("id", investigationId)
      .eq("user_id", userId)
      .maybeSingle();

    if (!inv) {
      return res.status(404).json({
        success: false,
        message: "Investigation not found.",
      });
    }

    const [entitiesRes, relsRes, causesRes, solutionsRes] = await Promise.all([
      req.supabase!
        .from("entities")
        .select("*")
        .eq("investigation_id", investigationId)
        .order("created_at", { ascending: true }),
      req.supabase!
        .from("entity_relationships")
        .select("*")
        .eq("investigation_id", investigationId)
        .order("created_at", { ascending: true }),
      req.supabase!
        .from("possible_causes")
        .select("*")
        .eq("investigation_id", investigationId)
        .order("rank", { ascending: true }),
      req.supabase!
        .from("solutions")
        .select("*")
        .eq("investigation_id", investigationId)
        .order("created_at", { ascending: true }),
    ]);

    return res.status(200).json({
      success: true,
      entities: entitiesRes.data ?? [],
      relationships: relsRes.data ?? [],
      possibleCauses: causesRes.data ?? [],
      solutions: solutionsRes.data ?? [],
    });
  } catch (error) {
    return next(error);
  }
});

// POST /api/investigations/:id/explorer/entities
router.post("/:id/explorer/entities", requireAuth, async (req, res, next) => {
  try {
    const parsed = createEntitySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid entity details.",
      });
    }

    const investigationId = getParam(req.params.id);
    const { data: entity, error } = await req.supabase!
      .from("entities")
      .insert({
        investigation_id: investigationId,
        user_id: req.user!.id,
        ...parsed.data,
      })
      .select("*")
      .single();

    if (error || !entity) {
      return res.status(400).json({
        success: false,
        message: error?.message || "Failed to create entity.",
      });
    }

    return res.status(201).json({
      success: true,
      entity,
    });
  } catch (error) {
    return next(error);
  }
});

// DELETE /api/investigations/:id/explorer/entities/:entityId
router.delete(
  "/:id/explorer/entities/:entityId",
  requireAuth,
  async (req, res, next) => {
    try {
      const investigationId = getParam(req.params.id);
      const entityId = getParam(req.params.entityId);

      const { error } = await req.supabase!
        .from("entities")
        .delete()
        .eq("id", entityId)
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

// POST /api/investigations/:id/explorer/relationships
router.post(
  "/:id/explorer/relationships",
  requireAuth,
  async (req, res, next) => {
    try {
      const parsed = createRelationshipSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid relationship details.",
        });
      }

      const investigationId = getParam(req.params.id);
      const { data: relationship, error } = await req.supabase!
        .from("entity_relationships")
        .insert({
          investigation_id: investigationId,
          user_id: req.user!.id,
          ...parsed.data,
        })
        .select("*")
        .single();

      if (error || !relationship) {
        return res.status(400).json({
          success: false,
          message: error?.message || "Failed to create relationship.",
        });
      }

      return res.status(201).json({
        success: true,
        relationship,
      });
    } catch (error) {
      return next(error);
    }
  }
);

// DELETE /api/investigations/:id/explorer/relationships/:relId
router.delete(
  "/:id/explorer/relationships/:relId",
  requireAuth,
  async (req, res, next) => {
    try {
      const investigationId = getParam(req.params.id);
      const relId = getParam(req.params.relId);

      const { error } = await req.supabase!
        .from("entity_relationships")
        .delete()
        .eq("id", relId)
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

