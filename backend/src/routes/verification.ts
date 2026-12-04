import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import {
  ensureDefaultSolutionForInvestigation,
  getVerificationChecks,
  getVerificationProgress,
  updateVerificationCheck,
} from "../services/verification.service.js";

const router = Router();

function getParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

async function findOwnedInvestigation(
  req: Express.Request,
  investigationId: string
) {
  const { data } = await req.supabase!
    .from("investigations")
    .select("id")
    .eq("id", investigationId)
    .eq("user_id", req.user!.id)
    .maybeSingle();
  return data;
}

// GET /api/investigations/:id/checks
router.get("/:id/checks", requireAuth, async (req, res, next) => {
  try {
    const investigationId = getParam(req.params.id);
    const owned = await findOwnedInvestigation(req, investigationId);
    if (!owned) {
      return res.status(404).json({
        success: false,
        message: "Investigation not found.",
      });
    }

    const [checks, progress] = await Promise.all([
      getVerificationChecks(req.supabase!, investigationId),
      getVerificationProgress(req.supabase!, investigationId),
    ]);

    return res.status(200).json({
      success: true,
      checks,
      progress,
    });
  } catch (error) {
    return next(error);
  }
});

// POST /api/investigations/:id/checks
router.post("/:id/checks", requireAuth, async (req, res, next) => {
  try {
    const investigationId = getParam(req.params.id);
    const owned = await findOwnedInvestigation(req, investigationId);
    if (!owned) {
      return res.status(404).json({
        success: false,
        message: "Investigation not found.",
      });
    }

    const description =
      typeof req.body?.description === "string"
        ? req.body.description.trim()
        : typeof req.body?.label === "string"
          ? req.body.label.trim()
          : "";

    if (!description) {
      return res.status(400).json({
        success: false,
        message: "Verification step description is required.",
      });
    }

    const solutionId =
      typeof req.body?.solution_id === "string" && req.body.solution_id.trim()
        ? req.body.solution_id.trim()
        : await ensureDefaultSolutionForInvestigation(
            req.supabase!,
            investigationId,
            req.user!.id
          );

    const { data: check, error } = await req.supabase!
      .from("verification_steps")
      .insert({
        solution_id: solutionId,
        user_id: req.user!.id,
        description,
        is_completed: false,
      })
      .select("*")
      .single();

    if (error || !check) {
      return res.status(400).json({
        success: false,
        message: error?.message || "Failed to add verification step.",
      });
    }

    const progress = await getVerificationProgress(
      req.supabase!,
      investigationId
    );

    return res.status(201).json({
      success: true,
      check,
      progress,
    });
  } catch (error) {
    return next(error);
  }
});

// PATCH /api/investigations/:id/checks/:checkId
router.patch("/:id/checks/:checkId", requireAuth, async (req, res, next) => {
  try {
    const investigationId = getParam(req.params.id);
    const checkId = getParam(req.params.checkId);
    const owned = await findOwnedInvestigation(req, investigationId);
    if (!owned) {
      return res.status(404).json({
        success: false,
        message: "Investigation not found.",
      });
    }

    const isCompleted =
      typeof req.body?.is_completed === "boolean"
        ? req.body.is_completed
        : typeof req.body?.done === "boolean"
          ? req.body.done
          : null;

    if (isCompleted === null) {
      return res.status(400).json({
        success: false,
        message: "The is_completed (or done) field must be true or false.",
      });
    }

    const updatedCheck = await updateVerificationCheck(
      req.supabase!,
      investigationId,
      checkId,
      isCompleted
    );

    if (!updatedCheck) {
      return res.status(404).json({
        success: false,
        message: "Verification step not found.",
      });
    }

    const progress = await getVerificationProgress(
      req.supabase!,
      investigationId
    );

    return res.status(200).json({
      success: true,
      message: "Verification step updated successfully.",
      check: updatedCheck,
      progress,
    });
  } catch (error) {
    return next(error);
  }
});

// DELETE /api/investigations/:id/checks/:checkId
router.delete("/:id/checks/:checkId", requireAuth, async (req, res, next) => {
  try {
    const investigationId = getParam(req.params.id);
    const checkId = getParam(req.params.checkId);
    const owned = await findOwnedInvestigation(req, investigationId);
    if (!owned) {
      return res.status(404).json({
        success: false,
        message: "Investigation not found.",
      });
    }

    const { error } = await req.supabase!
      .from("verification_steps")
      .delete()
      .eq("id", checkId)
      .eq("user_id", req.user!.id);

    if (error) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    const progress = await getVerificationProgress(
      req.supabase!,
      investigationId
    );

    return res.status(200).json({
      success: true,
      progress,
    });
  } catch (error) {
    return next(error);
  }
});

// GET /api/investigations/:id/progress
router.get("/:id/progress", requireAuth, async (req, res, next) => {
  try {
    const investigationId = getParam(req.params.id);
    const owned = await findOwnedInvestigation(req, investigationId);
    if (!owned) {
      return res.status(404).json({
        success: false,
        message: "Investigation not found.",
      });
    }

    const progress = await getVerificationProgress(
      req.supabase!,
      investigationId
    );

    return res.status(200).json({
      success: true,
      progress,
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
