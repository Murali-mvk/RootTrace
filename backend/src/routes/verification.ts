
import { Router } from "express";

import { prisma } from "../lib/prisma.js";

import { requireAuth } from "../middleware/requireAuth.js";

import {
  getVerificationChecks,
  updateVerificationCheck,
  getVerificationProgress,
} from "../services/verification.service.js";

const router = Router();

// ==========================================
// HELPER: GET PARAMETER
// ==========================================

function getParam(value: string | string[] | undefined): string {
  return Array.isArray(value)
    ? value[0] ?? ""
    : value ?? "";
}

// ==========================================
// HELPER: CHECK OWNERSHIP
// ==========================================

async function findOwnedInvestigation(
  investigationId: string,
  userId: string
) {

  return prisma.investigation.findFirst({
    where: {
      id: investigationId,
      userId,
    },
  });
}

// ==========================================
// GET VERIFICATION CHECKS
// GET /api/investigations/:id/checks
// ==========================================

router.get(
  "/:id/checks",
  requireAuth,
  async (req, res, next) => {

    try {

      const investigationId = getParam(req.params.id);

      const investigation = await findOwnedInvestigation(
        investigationId,
        req.user!.id
      );

      if (!investigation) {
        return res.status(404).json({
          success: false,
          message: "Investigation not found.",
        });
      }

      const checks = await getVerificationChecks(
        investigationId
      );

      const progress = await getVerificationProgress(
        investigationId
      );

      return res.status(200).json({
        success: true,
        checks,
        progress,
      });

    } catch (error) {
      next(error);
    }
  }
);

// ==========================================
// UPDATE VERIFICATION CHECK
// PATCH /api/investigations/:id/checks/:checkId
// ==========================================

router.patch(
  "/:id/checks/:checkId",
  requireAuth,
  async (req, res, next) => {

    try {

      const investigationId = getParam(req.params.id);
      const checkId = getParam(req.params.checkId);

      const investigation = await findOwnedInvestigation(
        investigationId,
        req.user!.id
      );

      if (!investigation) {
        return res.status(404).json({
          success: false,
          message: "Investigation not found.",
        });
      }

      const { done } = req.body ?? {};

      if (typeof done !== "boolean") {
        return res.status(400).json({
          success: false,
          message: "The done field must be true or false.",
        });
      }

      const updatedCheck = await updateVerificationCheck(
        investigationId,
        checkId,
        done
      );

      if (!updatedCheck) {
        return res.status(404).json({
          success: false,
          message: "Verification check not found.",
        });
      }

      const progress = await getVerificationProgress(
        investigationId
      );

      return res.status(200).json({
        success: true,
        message: "Verification check updated successfully.",
        check: updatedCheck,
        progress,
      });

    } catch (error) {
      next(error);
    }
  }
);

// ==========================================
// GET VERIFICATION PROGRESS
// GET /api/investigations/:id/progress
// ==========================================

router.get(
  "/:id/progress",
  requireAuth,
  async (req, res, next) => {

    try {

      const investigationId = getParam(req.params.id);

      const investigation = await findOwnedInvestigation(
        investigationId,
        req.user!.id
      );

      if (!investigation) {
        return res.status(404).json({
          success: false,
          message: "Investigation not found.",
        });
      }

      const progress = await getVerificationProgress(
        investigationId
      );

      return res.status(200).json({
        success: true,
        progress,
      });

    } catch (error) {
      next(error);
    }
  }
);

export default router;
