import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import {
  createInvestigationSchema,
  updateInvestigationSchema,
  investigationQuerySchema,
} from "../schemas/investigation.schema.js";
import { generateInvestigationCode } from "../utils/investigationCode.js";
import { logActivity } from "../services/activity.service.js";
import { getVerificationChecks } from "../services/verification.service.js";

const router = Router();

function getParamId(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? raw[0] ?? "" : raw ?? "";
}

function normalizeStatus(
  status?: string
): "active" | "resolved" | "archived" | undefined {
  if (!status) return undefined;
  const lower = status.toLowerCase();
  if (lower === "active" || lower === "resolved" || lower === "archived") {
    return lower;
  }
  return undefined;
}

// POST /api/investigations
router.post("/", requireAuth, async (req, res) => {
  const result = createInvestigationSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid investigation details.",
      errors: result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  const userId = req.user!.id;
  const code = generateInvestigationCode();

  const { data: investigation, error } = await req.supabase!
    .from("investigations")
    .insert({
      user_id: userId,
      code,
      title: result.data.title,
      category: result.data.category,
      severity: result.data.severity,
      language: result.data.language,
      environment: result.data.environment,
      description: result.data.description,
      tags: result.data.tags,
      status: "active",
      root_cause: "Not identified yet",
    })
    .select("*")
    .single();

  if (error || !investigation) {
    return res.status(400).json({
      success: false,
      message: error?.message || "Failed to create investigation.",
    });
  }

  await logActivity(req.supabase!, userId, "investigation.created", investigation.id, {
    title: investigation.title,
    code: investigation.code,
  });

  return res.status(201).json({
    success: true,
    message: "Investigation created successfully!",
    investigation,
  });
});

// GET /api/investigations
router.get("/", requireAuth, async (req, res) => {
  const result = investigationQuerySchema.safeParse(req.query);
  if (!result.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid filters or pagination values.",
      errors: result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  const { page, limit, status, severity, category, search } = result.data;
  const userId = req.user!.id;
  const offset = (page - 1) * limit;

  let query = req.supabase!
    .from("investigations")
    .select("*", { count: "exact" })
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  const normalizedStatus = normalizeStatus(status);
  if (normalizedStatus) query = query.eq("status", normalizedStatus);
  if (severity) query = query.eq("severity", severity);
  if (category) query = query.eq("category", category);
  if (search) {
    const safeSearch = search.replace(/[%_,()]/g, " ").trim();
    if (safeSearch) {
      query = query.or(
        `title.ilike.%${safeSearch}%,description.ilike.%${safeSearch}%,code.ilike.%${safeSearch}%`
      );
    }
  }

  const { data: investigations, count, error } = await query;
  if (error) {
    return res.status(500).json({
      success: false,
      message: `Failed to fetch investigations: ${error.message}`,
    });
  }

  const total = count ?? 0;
  const totalPages = Math.ceil(total / limit);

  return res.status(200).json({
    success: true,
    investigations: investigations ?? [],
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  });
});

// GET /api/investigations/:id
router.get("/:id", requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const investigationId = getParamId(req.params.id);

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

  const [evidenceRes, causesRes, solutionsRes, checks] = await Promise.all([
    req.supabase!
      .from("evidence")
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
    getVerificationChecks(req.supabase!, investigationId),
  ]);

  return res.status(200).json({
    success: true,
    investigation: {
      ...investigation,
      evidence: evidenceRes.data ?? [],
      possible_causes: causesRes.data ?? [],
      solutions: solutionsRes.data ?? [],
      verification_steps: checks,
    },
  });
});

// PATCH /api/investigations/:id
router.patch("/:id", requireAuth, async (req, res) => {
  const result = updateInvestigationSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid update details.",
      errors: result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  const userId = req.user!.id;
  const investigationId = getParamId(req.params.id);

  const updatePayload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (result.data.title !== undefined) updatePayload.title = result.data.title;
  if (result.data.category !== undefined) updatePayload.category = result.data.category;
  if (result.data.severity !== undefined) updatePayload.severity = result.data.severity;
  if (result.data.language !== undefined) updatePayload.language = result.data.language;
  if (result.data.environment !== undefined) updatePayload.environment = result.data.environment;
  if (result.data.description !== undefined) updatePayload.description = result.data.description;
  if (result.data.tags !== undefined) updatePayload.tags = result.data.tags;

  const rootCauseValue = result.data.root_cause ?? result.data.rootCause;
  if (rootCauseValue !== undefined) updatePayload.root_cause = rootCauseValue;

  const nextStatus = normalizeStatus(result.data.status);
  if (nextStatus !== undefined) {
    updatePayload.status = nextStatus;
    updatePayload.resolved_at =
      nextStatus === "resolved" ? new Date().toISOString() : null;
  }

  const { data: investigation, error } = await req.supabase!
    .from("investigations")
    .update(updatePayload)
    .eq("id", investigationId)
    .eq("user_id", userId)
    .select("*")
    .maybeSingle();

  if (error || !investigation) {
    return res.status(404).json({
      success: false,
      message: error?.message || "Investigation not found.",
    });
  }

  await logActivity(req.supabase!, userId, "investigation.updated", investigation.id, {
    fields: Object.keys(updatePayload),
  });

  return res.status(200).json({
    success: true,
    message: "Investigation updated successfully!",
    investigation,
  });
});

// DELETE /api/investigations/:id
router.delete("/:id", requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const investigationId = getParamId(req.params.id);

  const { data: deleted, error } = await req.supabase!
    .from("investigations")
    .delete()
    .eq("id", investigationId)
    .eq("user_id", userId)
    .select("id, title");

  if (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }

  if (!deleted || deleted.length === 0) {
    return res.status(404).json({
      success: false,
      message: "Investigation not found.",
    });
  }

  await logActivity(req.supabase!, userId, "investigation.deleted", null, {
    investigationId,
    title: deleted[0]?.title,
  });

  return res.status(200).json({
    success: true,
    message: "Investigation deleted successfully!",
  });
});

export default router;
