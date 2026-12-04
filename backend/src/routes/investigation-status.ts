import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { getVerificationProgress } from "../services/verification.service.js";
import { logActivity } from "../services/activity.service.js";

const router = Router();

function getParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

// PATCH /api/investigations/:id/resolve
router.patch("/:id/resolve", requireAuth, async (req, res, next) => {
  try {
    const investigationId = getParam(req.params.id);
    const userId = req.user!.id;

    const { data: investigation, error } = await req.supabase!
      .from("investigations")
      .select("*")
      .eq("id", investigationId)
      .eq("user_id", userId)
      .maybeSingle();

    if (error || !investigation) {
      return res.status(404).json({
        success: false,
        message: "Investigation not found.",
      });
    }

    if (investigation.status === "resolved") {
      return res.status(400).json({
        success: false,
        message: "Investigation is already resolved.",
      });
    }

    const progress = await getVerificationProgress(
      req.supabase!,
      investigationId
    );

    if (progress.total > 0 && !progress.allCompleted) {
      return res.status(400).json({
        success: false,
        message:
          "Complete all verification steps before resolving the investigation.",
        progress,
      });
    }

    const { data: updated, error: updateErr } = await req.supabase!
      .from("investigations")
      .update({
        status: "resolved",
        resolved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", investigationId)
      .eq("user_id", userId)
      .select("*")
      .single();

    if (updateErr || !updated) {
      return res.status(400).json({
        success: false,
        message: updateErr?.message || "Failed to resolve investigation.",
      });
    }

    await logActivity(req.supabase!, userId, "investigation.resolved", investigationId);

    return res.status(200).json({
      success: true,
      message: "Investigation resolved successfully.",
      investigation: updated,
    });
  } catch (error) {
    return next(error);
  }
});

// PATCH /api/investigations/:id/reopen
router.patch("/:id/reopen", requireAuth, async (req, res, next) => {
  try {
    const investigationId = getParam(req.params.id);
    const userId = req.user!.id;

    const { data: investigation, error } = await req.supabase!
      .from("investigations")
      .select("*")
      .eq("id", investigationId)
      .eq("user_id", userId)
      .maybeSingle();

    if (error || !investigation) {
      return res.status(404).json({
        success: false,
        message: "Investigation not found.",
      });
    }

    if (investigation.status === "active") {
      return res.status(400).json({
        success: false,
        message: "Investigation is already active.",
      });
    }

    const { data: updated, error: updateErr } = await req.supabase!
      .from("investigations")
      .update({
        status: "active",
        resolved_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", investigationId)
      .eq("user_id", userId)
      .select("*")
      .single();

    if (updateErr || !updated) {
      return res.status(400).json({
        success: false,
        message: updateErr?.message || "Failed to reopen investigation.",
      });
    }

    await logActivity(req.supabase!, userId, "investigation.reopened", investigationId);

    return res.status(200).json({
      success: true,
      message: "Investigation reopened successfully.",
      investigation: updated,
    });
  } catch (error) {
    return next(error);
  }
});

// PATCH /api/investigations/:id/archive
router.patch("/:id/archive", requireAuth, async (req, res, next) => {
  try {
    const investigationId = getParam(req.params.id);
    const userId = req.user!.id;

    const { data: updated, error } = await req.supabase!
      .from("investigations")
      .update({
        status: "archived",
        updated_at: new Date().toISOString(),
      })
      .eq("id", investigationId)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle();

    if (error || !updated) {
      return res.status(404).json({
        success: false,
        message: error?.message || "Investigation not found.",
      });
    }

    await logActivity(req.supabase!, userId, "investigation.archived", investigationId);

    return res.status(200).json({
      success: true,
      message: "Investigation archived successfully.",
      investigation: updated,
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
