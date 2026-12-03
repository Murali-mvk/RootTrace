
import {
  Router,
  type Request,
  type RequestHandler,
} from "express";

import { unlink } from "node:fs/promises";
import path from "node:path";

import { prisma } from "../lib/prisma.js";
import {
  upload,
  uploadDirectory,
} from "../lib/upload.js";

import { requireAuth } from "../middleware/requireAuth.js";

import { createEvidenceSchema } from "../schemas/evidence.schema.js";

const router = Router();

// ==========================================
// GET ROUTE PARAMETER
// ==========================================

function getParamId(req: Request): string {
  const value = req.params.id;

  return Array.isArray(value)
    ? value[0] ?? ""
    : value;
}

// ==========================================
// CHECK INVESTIGATION OWNERSHIP
// ==========================================

const ensureInvestigationOwner: RequestHandler = async (
  req,
  res,
  next
) => {
  const investigationId = getParamId(req);

  const investigation = await prisma.investigation.findFirst({
    where: {
      id: investigationId,
      userId: req.user!.id,
    },
    select: {
      id: true,
    },
  });

  if (!investigation) {
    return res.status(404).json({
      success: false,
      message: "Investigation not found.",
    });
  }

  next();
};

// ==========================================
// HANDLE MULTER ERRORS
// ==========================================

const uploadMiddleware: RequestHandler = (
  req,
  res,
  next
) => {
  upload.array("files", 10)(req, res, (error) => {
    if (error) {
      return res.status(400).json({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "File upload failed.",
      });
    }

    next();
  });
};

// ==========================================
// ADD TEXT EVIDENCE
// POST /api/investigations/:id/evidence
// ==========================================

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

    const investigationId = getParamId(req);

    const evidence = await prisma.evidence.create({
      data: {
        investigationId,
        kind: result.data.kind,
        title: result.data.title,
        content: result.data.content,
      },
    });

    return res.status(201).json({
      success: true,
      message: "Evidence added successfully!",
      evidence,
    });
  }
);

// ==========================================
// UPLOAD MULTIPLE SCREENSHOTS
// POST /api/investigations/:id/evidence/uploads
// ==========================================

router.post(
  "/:id/evidence/uploads",
  requireAuth,
  ensureInvestigationOwner,
  uploadMiddleware,
  async (req, res) => {
    const investigationId = getParamId(req);

    const files = req.files as Express.Multer.File[];

    if (!files || files.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Please select at least one image.",
      });
    }

    try {
      const evidenceRecords = await Promise.all(
        files.map((file) =>
          prisma.evidence.create({
            data: {
              investigationId,
              kind: "screenshot",
              title: file.originalname,
              content: "",
              fileUrl: file.filename,
              fileName: file.originalname,
            },
          })
        )
      );

      return res.status(201).json({
        success: true,
        message: "Images uploaded successfully!",
        count: evidenceRecords.length,
        evidence: evidenceRecords,
      });
    } catch (error) {
      // Remove files if database saving fails
      await Promise.all(
        files.map((file) =>
          unlink(file.path).catch(() => undefined)
        )
      );

      throw error;
    }
  }
);

// ==========================================
// GET ALL EVIDENCE
// GET /api/investigations/:id/evidence
// ==========================================

router.get(
  "/:id/evidence",
  requireAuth,
  ensureInvestigationOwner,
  async (req, res) => {
    const investigationId = getParamId(req);

    const evidence = await prisma.evidence.findMany({
      where: {
        investigationId,
      },
      orderBy: {
        createdAt: "asc",
      },
    });

    return res.status(200).json({
      success: true,
      count: evidence.length,
      evidence,
    });
  }
);

// ==========================================
// VIEW / DOWNLOAD AN UPLOADED IMAGE
// GET /api/investigations/:id/evidence/:evidenceId/file
// ==========================================

router.get(
  "/:id/evidence/:evidenceId/file",
  requireAuth,
  ensureInvestigationOwner,
  async (req, res) => {
    const investigationId = getParamId(req);

    const rawEvidenceId = req.params.evidenceId;

    const evidenceId = Array.isArray(rawEvidenceId)
      ? rawEvidenceId[0] ?? ""
      : rawEvidenceId;

    const evidence = await prisma.evidence.findFirst({
      where: {
        id: evidenceId,
        investigationId,
      },
    });

    if (!evidence || !evidence.fileUrl) {
      return res.status(404).json({
        success: false,
        message: "Uploaded file not found.",
      });
    }

    // Only allow the generated filename, not a path
    if (path.basename(evidence.fileUrl) !== evidence.fileUrl) {
      return res.status(400).json({
        success: false,
        message: "Invalid file path.",
      });
    }

    const filePath = path.join(
      uploadDirectory,
      evidence.fileUrl
    );

    return res.sendFile(filePath, (error) => {
      if (error && !res.headersSent) {
        res.status(404).json({
          success: false,
          message: "File could not be found.",
        });
      }
    });
  }
);

// ==========================================
// DELETE EVIDENCE
// DELETE /api/investigations/:id/evidence/:evidenceId
// ==========================================

router.delete(
  "/:id/evidence/:evidenceId",
  requireAuth,
  ensureInvestigationOwner,
  async (req, res) => {
    const investigationId = getParamId(req);

    const rawEvidenceId = req.params.evidenceId;

    const evidenceId = Array.isArray(rawEvidenceId)
      ? rawEvidenceId[0] ?? ""
      : rawEvidenceId;

    const evidence = await prisma.evidence.findFirst({
      where: {
        id: evidenceId,
        investigationId,
      },
    });

    if (!evidence) {
      return res.status(404).json({
        success: false,
        message: "Evidence not found.",
      });
    }

    await prisma.evidence.delete({
      where: {
        id: evidence.id,
      },
    });

    // Delete the physical file if this evidence has one
    if (evidence.fileUrl) {
      if (path.basename(evidence.fileUrl) === evidence.fileUrl) {
        const filePath = path.join(
          uploadDirectory,
          evidence.fileUrl
        );

        await unlink(filePath).catch(() => undefined);
      }
    }

    return res.status(200).json({
      success: true,
      message: "Evidence deleted successfully!",
    });
  }
);

export default router;
