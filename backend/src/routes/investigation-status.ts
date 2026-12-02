
import { Router } from "express";

import { prisma } from "../lib/prisma.js";

import { requireAuth } from "../middleware/requireAuth.js";

import { getVerificationProgress } from "../services/verification.service.js";

const router = Router();

// ==========================================
// HELPER: GET INVESTIGATION ID
// ==========================================

function getParam(value: string | string[] | undefined): string {
  return Array.isArray(value)
    ? value[0] ?? ""
    : value ?? "";
}

// ==========================================
// RESOLVE INVESTIGATION
// PATCH /api/investigations/:id/resolve
// ==========================================

router.patch(
  "/:id/resolve",
  requireAuth,
  async (req, res, next) => {

    try {

      const investigationId = getParam(req.params.id);

      const investigation =
        await prisma.investigation.findFirst({
          where: {
            id: investigationId,
            userId: req.user!.id,
          },
        });

      if (!investigation) {
        return res.status(404).json({
          success: false,
          message: "Investigation not found.",
        });
      }

      if (investigation.status === "Resolved") {
        return res.status(400).json({
          success: false,
          message: "Investigation is already resolved.",
        });
      }

      const progress = await getVerificationProgress(
        investigationId
      );

      if (!progress.allCompleted) {
        return res.status(400).json({
          success: false,
          message:
            "Complete all verification checks before resolving the investigation.",
          progress,
        });
      }

      const updatedInvestigation =
        await prisma.investigation.update({
          where: {
            id: investigationId,
          },

          data: {
            status: "Resolved",
            resolvedAt: new Date(),
          },
        });

      return res.status(200).json({
        success: true,
        message: "Investigation resolved successfully.",
        investigation: updatedInvestigation,
      });

    } catch (error) {
      next(error);
    }
  }
);

// ==========================================
// REOPEN INVESTIGATION
// PATCH /api/investigations/:id/reopen
// ==========================================

router.patch(
  "/:id/reopen",
  requireAuth,
  async (req, res, next) => {

    try {

      const investigationId = getParam(req.params.id);

      const investigation =
        await prisma.investigation.findFirst({
          where: {
            id: investigationId,
            userId: req.user!.id,
          },
        });

      if (!investigation) {
        return res.status(404).json({
          success: false,
          message: "Investigation not found.",
        });
      }

      if (investigation.status !== "Resolved") {
        return res.status(400).json({
          success: false,
          message: "Only resolved investigations can be reopened.",
        });
      }

      const updatedInvestigation =
        await prisma.investigation.update({
          where: {
            id: investigationId,
          },

          data: {
            status: "Active",
            resolvedAt: null,
          },
        });

      return res.status(200).json({
        success: true,
        message: "Investigation reopened successfully.",
        investigation: updatedInvestigation,
      });

    } catch (error) {
      next(error);
    }
  }
);

export default router;
