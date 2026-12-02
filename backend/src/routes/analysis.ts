
import { Router } from "express";

import { prisma } from "../lib/prisma.js";

import { requireAuth } from "../middleware/requireAuth.js";

import { analyzeInvestigation } from "../services/analysis.service.js";

import { Prisma } from "../../generated/prisma/client.js";

import {
  createVerificationChecks,
} from "../services/verification.service.js";

const router = Router();

// ==========================================
// ANALYSE INVESTIGATION
// POST /api/investigations/:id/analyze
// ==========================================

router.post(
  "/:id/analyze",
  requireAuth,
  async (req, res, next) => {

    try {

      // ------------------------------------
      // GET INVESTIGATION ID
      // ------------------------------------

      const rawId = req.params.id;

      const investigationId = Array.isArray(rawId)
        ? rawId[0] ?? ""
        : rawId;

      // ------------------------------------
      // CHECK INVESTIGATION OWNERSHIP
      // ------------------------------------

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

      // ------------------------------------
      // GET ALL EVIDENCE
      // ------------------------------------

      const evidence = await prisma.evidence.findMany({
        where: {
          investigationId: investigation.id,
        },
        orderBy: {
          createdAt: "asc",
        },
      });

      if (evidence.length === 0) {
        return res.status(400).json({
          success: false,
          message:
            "Please add evidence before requesting AI analysis.",
        });
      }

      // ------------------------------------
      // RUN AI ANALYSIS
      // ------------------------------------

      const analysis = await analyzeInvestigation(
        investigation,
        evidence
      );

      // ------------------------------------
      // SAVE ANALYSIS IN DATABASE
      // ------------------------------------

      await prisma.investigation.update({
        where: {
          id: investigation.id,
        },

        data: {
          rootCause: analysis.rootCause,

          analysis:
            analysis as Prisma.InputJsonValue,
        },
      });

      const verificationChecks =
  await createVerificationChecks(
    investigation.id,
    analysis
  );

      // ------------------------------------
      // SEND RESPONSE
      // ------------------------------------

      return res.status(200).json({
  success: true,
  message: "Root cause analysis completed successfully.",
  analysis,
  verificationChecks,
});
    } catch (error) {

      next(error);

    }
  }
);

export default router;
