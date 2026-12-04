import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();

const causeSchema = z.object({
  title: z.string().trim().min(1).max(200),
  explanation: z.string().trim().max(5000).optional().default(""),
  confidence: z.number().min(0).max(100).optional().nullable(),
  rank: z.number().int().min(1).optional().nullable(),
  is_root_cause: z.boolean().optional().default(false),
});

const solutionSchema = z.object({
  cause_id: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(8000).optional().default(""),
  status: z
    .enum(["suggested", "in_progress", "completed", "failed"])
    .optional()
    .default("suggested"),
});

function getParam(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? raw[0] ?? "" : raw ?? "";
}

// ==========================================
// POSSIBLE CAUSES
// ==========================================

router.get("/:id/causes", requireAuth, async (req, res, next) => {
  try {
    const investigationId = getParam(req.params.id);
    const { data, error } = await req.supabase!
      .from("possible_causes")
      .select("*")
      .eq("investigation_id", investigationId)
      .eq("user_id", req.user!.id)
      .order("rank", { ascending: true });

    if (error) {
      return res.status(500).json({ success: false, message: error.message });
    }

    return res.status(200).json({ success: true, causes: data ?? [] });
  } catch (error) {
    return next(error);
  }
});

router.post("/:id/causes", requireAuth, async (req, res, next) => {
  try {
    const parsed = causeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid possible cause details.",
      });
    }

    const investigationId = getParam(req.params.id);
    const { data: cause, error } = await req.supabase!
      .from("possible_causes")
      .insert({
        investigation_id: investigationId,
        user_id: req.user!.id,
        ...parsed.data,
      })
      .select("*")
      .single();

    if (error || !cause) {
      return res.status(400).json({
        success: false,
        message: error?.message || "Failed to save possible cause.",
      });
    }

    return res.status(201).json({ success: true, cause });
  } catch (error) {
    return next(error);
  }
});

router.patch("/:id/causes/:causeId", requireAuth, async (req, res, next) => {
  try {
    const parsed = causeSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid cause update.",
      });
    }

    const investigationId = getParam(req.params.id);
    const causeId = getParam(req.params.causeId);

    const { data: cause, error } = await req.supabase!
      .from("possible_causes")
      .update(parsed.data)
      .eq("id", causeId)
      .eq("investigation_id", investigationId)
      .eq("user_id", req.user!.id)
      .select("*")
      .maybeSingle();

    if (error || !cause) {
      return res.status(404).json({
        success: false,
        message: error?.message || "Possible cause not found.",
      });
    }

    return res.status(200).json({ success: true, cause });
  } catch (error) {
    return next(error);
  }
});

router.delete("/:id/causes/:causeId", requireAuth, async (req, res, next) => {
  try {
    const investigationId = getParam(req.params.id);
    const causeId = getParam(req.params.causeId);

    const { error } = await req.supabase!
      .from("possible_causes")
      .delete()
      .eq("id", causeId)
      .eq("investigation_id", investigationId)
      .eq("user_id", req.user!.id);

    if (error) {
      return res.status(400).json({ success: false, message: error.message });
    }

    return res.status(200).json({ success: true });
  } catch (error) {
    return next(error);
  }
});

// ==========================================
// SOLUTIONS
// ==========================================

router.get("/:id/solutions", requireAuth, async (req, res, next) => {
  try {
    const investigationId = getParam(req.params.id);
    const { data, error } = await req.supabase!
      .from("solutions")
      .select("*")
      .eq("investigation_id", investigationId)
      .eq("user_id", req.user!.id)
      .order("created_at", { ascending: true });

    if (error) {
      return res.status(500).json({ success: false, message: error.message });
    }

    return res.status(200).json({ success: true, solutions: data ?? [] });
  } catch (error) {
    return next(error);
  }
});

router.post("/:id/solutions", requireAuth, async (req, res, next) => {
  try {
    const parsed = solutionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid solution details.",
      });
    }

    const investigationId = getParam(req.params.id);
    const { data: solution, error } = await req.supabase!
      .from("solutions")
      .insert({
        investigation_id: investigationId,
        user_id: req.user!.id,
        ...parsed.data,
      })
      .select("*")
      .single();

    if (error || !solution) {
      return res.status(400).json({
        success: false,
        message: error?.message || "Failed to save solution.",
      });
    }

    return res.status(201).json({ success: true, solution });
  } catch (error) {
    return next(error);
  }
});

router.patch(
  "/:id/solutions/:solutionId",
  requireAuth,
  async (req, res, next) => {
    try {
      const parsed = solutionSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid solution update.",
        });
      }

      const investigationId = getParam(req.params.id);
      const solutionId = getParam(req.params.solutionId);

      const { data: solution, error } = await req.supabase!
        .from("solutions")
        .update(parsed.data)
        .eq("id", solutionId)
        .eq("investigation_id", investigationId)
        .eq("user_id", req.user!.id)
        .select("*")
        .maybeSingle();

      if (error || !solution) {
        return res.status(404).json({
          success: false,
          message: error?.message || "Solution not found.",
        });
      }

      return res.status(200).json({ success: true, solution });
    } catch (error) {
      return next(error);
    }
  }
);

router.delete(
  "/:id/solutions/:solutionId",
  requireAuth,
  async (req, res, next) => {
    try {
      const investigationId = getParam(req.params.id);
      const solutionId = getParam(req.params.solutionId);

      const { error } = await req.supabase!
        .from("solutions")
        .delete()
        .eq("id", solutionId)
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

