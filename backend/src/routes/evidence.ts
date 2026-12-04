import {
  Router,
  type Request,
  type RequestHandler,
} from "express";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { EVIDENCE_BUCKET } from "../lib/supabase.js";
import { inferEvidenceType, upload } from "../lib/upload.js";
import { requireAuth } from "../middleware/requireAuth.js";
import {
  createEvidenceSchema,
  normalizeEvidenceType,
  updateEvidenceSchema,
} from "../schemas/evidence.schema.js";
import { extractDocumentText } from "../services/documentExtractor.service.js";
import { logActivity } from "../services/activity.service.js";

const router = Router();

function getParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

function sanitizeFileName(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, "_");
  return base || "evidence-file";
}

const ensureInvestigationOwner: RequestHandler = async (req, res, next) => {
  const investigationId = getParam(req.params.id);
  const { data, error } = await req.supabase!
    .from("investigations")
    .select("id")
    .eq("id", investigationId)
    .eq("user_id", req.user!.id)
    .maybeSingle();

  if (error || !data) {
    return res.status(404).json({
      success: false,
      message: "Investigation not found.",
    });
  }

  return next();
};

const uploadMiddleware: RequestHandler = (req, res, next) => {
  upload.array("files", 10)(req, res, (error) => {
    if (error) {
      return res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : "File upload failed.",
      });
    }
    return next();
  });
};

// POST /api/investigations/:id/evidence (text/code/log/config evidence)
router.post(
  "/:id/evidence",
  requireAuth,
  ensureInvestigationOwner,
  async (req, res) => {
    const result = createEvidenceSchema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid evidence details.",
        errors: result.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const investigationId = getParam(req.params.id);
    const evidenceType = normalizeEvidenceType(
      result.data.evidence_type ?? result.data.kind
    );

    const { data: evidence, error } = await req.supabase!
      .from("evidence")
      .insert({
        investigation_id: investigationId,
        user_id: req.user!.id,
        evidence_type: evidenceType,
        title: result.data.title,
        content: result.data.content,
        metadata: {},
      })
      .select("*")
      .single();

    if (error || !evidence) {
      return res.status(400).json({
        success: false,
        message: error?.message || "Failed to add evidence.",
      });
    }

    await logActivity(req.supabase!, req.user!.id, "evidence.created", investigationId, {
      evidenceId: evidence.id,
      title: evidence.title,
      type: evidence.evidence_type,
    });

    return res.status(201).json({
      success: true,
      message: "Evidence added successfully!",
      evidence,
    });
  }
);

// POST /api/investigations/:id/evidence/uploads (file uploads to roottrace-evidence/{user_id}/{investigation_id}/{filename})
router.post(
  "/:id/evidence/uploads",
  requireAuth,
  ensureInvestigationOwner,
  uploadMiddleware,
  async (req, res) => {
    const investigationId = getParam(req.params.id);
    const userId = req.user!.id;
    const files = (req.files as Express.Multer.File[]) ?? [];

    if (files.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please select at least one file to upload.",
      });
    }

    const createdRecords: unknown[] = [];

    for (const file of files) {
      const safeName = sanitizeFileName(file.originalname);
      const storageFileName = `${randomUUID().slice(0, 8)}-${safeName}`;
      const storagePath = `${userId}/${investigationId}/${storageFileName}`;

      const { error: uploadError } = await req.supabase!.storage
        .from(EVIDENCE_BUCKET)
        .upload(storagePath, file.buffer, {
          contentType: file.mimetype || "application/octet-stream",
          upsert: false,
        });

      if (uploadError) {
        return res.status(500).json({
          success: false,
          message: `Storage upload failed for ${file.originalname}: ${uploadError.message}`,
        });
      }

      const extraction = await extractDocumentText(
        file.buffer,
        file.originalname,
        file.mimetype
      );

      const evidenceType = inferEvidenceType(file.originalname, file.mimetype);

      const { data: record, error: dbError } = await req.supabase!
        .from("evidence")
        .insert({
          investigation_id: investigationId,
          user_id: userId,
          evidence_type: evidenceType,
          title: file.originalname,
          content: extraction.extractedText,
          file_path: storagePath,
          metadata: {
            fileName: file.originalname,
            mimeType: file.mimetype,
            size: file.size,
            storageBucket: EVIDENCE_BUCKET,
            extractedText: extraction.extractedText,
            extractionTruncated: extraction.truncated,
            extractionSupported: extraction.supported,
            extractionNote: extraction.note ?? null,
          },
        })
        .select("*")
        .single();

      if (dbError || !record) {
        // Clean up uploaded object if DB insert fails
        await req.supabase!.storage.from(EVIDENCE_BUCKET).remove([storagePath]);
        return res.status(400).json({
          success: false,
          message: dbError?.message || "Failed to save evidence metadata.",
        });
      }

      createdRecords.push(record);
    }

    await logActivity(req.supabase!, userId, "evidence.uploaded", investigationId, {
      count: createdRecords.length,
    });

    return res.status(201).json({
      success: true,
      message: `${createdRecords.length} file(s) uploaded successfully!`,
      count: createdRecords.length,
      evidence: createdRecords,
    });
  }
);

// GET /api/investigations/:id/evidence
router.get(
  "/:id/evidence",
  requireAuth,
  ensureInvestigationOwner,
  async (req, res) => {
    const investigationId = getParam(req.params.id);
    const { data: evidence, error } = await req.supabase!
      .from("evidence")
      .select("*")
      .eq("investigation_id", investigationId)
      .order("created_at", { ascending: true });

    if (error) {
      return res.status(500).json({
        success: false,
        message: error.message,
      });
    }

    return res.status(200).json({
      success: true,
      count: (evidence ?? []).length,
      evidence: evidence ?? [],
    });
  }
);

// PATCH /api/investigations/:id/evidence/:evidenceId
router.patch(
  "/:id/evidence/:evidenceId",
  requireAuth,
  ensureInvestigationOwner,
  async (req, res) => {
    const parsed = updateEvidenceSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid evidence update details.",
      });
    }

    const investigationId = getParam(req.params.id);
    const evidenceId = getParam(req.params.evidenceId);

    const updatePayload: Record<string, unknown> = {};
    if (parsed.data.title !== undefined) updatePayload.title = parsed.data.title;
    if (parsed.data.content !== undefined) updatePayload.content = parsed.data.content;
    if (parsed.data.evidence_type || parsed.data.kind) {
      updatePayload.evidence_type = normalizeEvidenceType(
        parsed.data.evidence_type ?? parsed.data.kind
      );
    }

    const { data: evidence, error } = await req.supabase!
      .from("evidence")
      .update(updatePayload)
      .eq("id", evidenceId)
      .eq("investigation_id", investigationId)
      .eq("user_id", req.user!.id)
      .select("*")
      .maybeSingle();

    if (error || !evidence) {
      return res.status(404).json({
        success: false,
        message: error?.message || "Evidence not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Evidence updated successfully.",
      evidence,
    });
  }
);

// GET /api/investigations/:id/evidence/:evidenceId/file (signed URL or stream download)
router.get(
  "/:id/evidence/:evidenceId/file",
  requireAuth,
  ensureInvestigationOwner,
  async (req, res) => {
    const investigationId = getParam(req.params.id);
    const evidenceId = getParam(req.params.evidenceId);

    const { data: evidence, error } = await req.supabase!
      .from("evidence")
      .select("*")
      .eq("id", evidenceId)
      .eq("investigation_id", investigationId)
      .eq("user_id", req.user!.id)
      .maybeSingle();

    if (error || !evidence || !evidence.file_path) {
      return res.status(404).json({
        success: false,
        message: "Uploaded file not found.",
      });
    }

    if (req.query.mode === "url") {
      const { data: signed, error: signErr } = await req.supabase!.storage
        .from(EVIDENCE_BUCKET)
        .createSignedUrl(evidence.file_path, 300);

      if (signErr || !signed?.signedUrl) {
        return res.status(500).json({
          success: false,
          message: signErr?.message || "Failed to generate signed URL.",
        });
      }

      return res.status(200).json({
        success: true,
        signedUrl: signed.signedUrl,
        fileName:
          (evidence.metadata as Record<string, unknown> | null)?.fileName ??
          evidence.title,
      });
    }

    const { data: fileBlob, error: dlError } = await req.supabase!.storage
      .from(EVIDENCE_BUCKET)
      .download(evidence.file_path);

    if (dlError || !fileBlob) {
      return res.status(404).json({
        success: false,
        message: dlError?.message || "File could not be downloaded.",
      });
    }

    const meta = (evidence.metadata ?? {}) as Record<string, unknown>;
    const fileName =
      typeof meta.fileName === "string" ? meta.fileName : evidence.title;
    const mimeType =
      typeof meta.mimeType === "string"
        ? meta.mimeType
        : "application/octet-stream";

    const arrayBuffer = await fileBlob.arrayBuffer();
    res.setHeader("Content-Type", mimeType);
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${sanitizeFileName(fileName)}"`
    );
    return res.send(Buffer.from(arrayBuffer));
  }
);

// DELETE /api/investigations/:id/evidence/:evidenceId
router.delete(
  "/:id/evidence/:evidenceId",
  requireAuth,
  ensureInvestigationOwner,
  async (req, res) => {
    const investigationId = getParam(req.params.id);
    const evidenceId = getParam(req.params.evidenceId);

    const { data: evidence, error: findErr } = await req.supabase!
      .from("evidence")
      .select("*")
      .eq("id", evidenceId)
      .eq("investigation_id", investigationId)
      .eq("user_id", req.user!.id)
      .maybeSingle();

    if (findErr || !evidence) {
      return res.status(404).json({
        success: false,
        message: "Evidence not found.",
      });
    }

    const { error: delErr } = await req.supabase!
      .from("evidence")
      .delete()
      .eq("id", evidenceId)
      .eq("user_id", req.user!.id);

    if (delErr) {
      return res.status(400).json({
        success: false,
        message: delErr.message,
      });
    }

    if (evidence.file_path) {
      await req.supabase!.storage
        .from(EVIDENCE_BUCKET)
        .remove([evidence.file_path]);
    }

    await logActivity(req.supabase!, req.user!.id, "evidence.deleted", investigationId, {
      evidenceId,
      title: evidence.title,
    });

    return res.status(200).json({
      success: true,
      message: "Evidence deleted successfully!",
    });
  }
);

export default router;
