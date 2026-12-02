
import { prisma } from "../lib/prisma.js";

import type { AnalysisResult } from "../schemas/analysis.schema.js";

// ==========================================
// GENERATE VERIFICATION CHECKS
// ==========================================

export async function createVerificationChecks(
  investigationId: string,
  analysis: AnalysisResult
) {

  const steps = analysis.verificationSteps;

  if (!steps || steps.length === 0) {
    return [];
  }

  // Avoid creating duplicate checks when analysis
  // is requested more than once.

  const existingChecks =
    await prisma.verificationCheck.findMany({
      where: {
        investigationId,
      },
    });

  if (existingChecks.length > 0) {
    return existingChecks;
  }

  const checks = await prisma.verificationCheck.createMany({
    data: steps.map((step, index) => ({
      investigationId,
      label: step,
      done: false,
      position: index,
    })),
  });

  return prisma.verificationCheck.findMany({
    where: {
      investigationId,
    },
    orderBy: {
      position: "asc",
    },
  });
}

// ==========================================
// GET VERIFICATION CHECKS
// ==========================================

export async function getVerificationChecks(
  investigationId: string
) {

  return prisma.verificationCheck.findMany({
    where: {
      investigationId,
    },
    orderBy: {
      position: "asc",
    },
  });
}

// ==========================================
// UPDATE A VERIFICATION CHECK
// ==========================================

export async function updateVerificationCheck(
  investigationId: string,
  checkId: string,
  done: boolean
) {

  const check = await prisma.verificationCheck.findFirst({
    where: {
      id: checkId,
      investigationId,
    },
  });

  if (!check) {
    return null;
  }

  return prisma.verificationCheck.update({
    where: {
      id: checkId,
    },
    data: {
      done,
    },
  });
}

// ==========================================
// GET VERIFICATION PROGRESS
// ==========================================

export async function getVerificationProgress(
  investigationId: string
) {

  const checks = await prisma.verificationCheck.findMany({
    where: {
      investigationId,
    },
  });

  const total = checks.length;

  const completed = checks.filter(
    (check) => check.done
  ).length;

  const remaining = total - completed;

  const percentage =
    total === 0
      ? 0
      : Math.round((completed / total) * 100);

  return {
    total,
    completed,
    remaining,
    percentage,
    allCompleted: total > 0 && completed === total,
  };
}
