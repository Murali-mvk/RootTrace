
import { Router } from "express";

import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/requireAuth.js";

import {
  createInvestigationSchema,
  updateInvestigationSchema,
  investigationQuerySchema,
} from "../schemas/investigation.schema.js";

import { generateInvestigationCode } from "../utils/investigationCode.js";

const router = Router();

// ==========================================
// CREATE INVESTIGATION
// POST /api/investigations
// ==========================================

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

  const investigation = await prisma.investigation.create({
    data: {
      ...result.data,
      code: generateInvestigationCode(),
      userId,
    },
    include: {
      _count: {
        select: {
          evidence: true,
          checks: true,
        },
      },
    },
  });

  return res.status(201).json({
    success: true,
    message: "Investigation created successfully!",
    investigation,
  });
});

// ==========================================
// GET ALL INVESTIGATIONS
// GET /api/investigations
// ==========================================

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

  const {
    page,
    limit,
    status,
    severity,
    category,
    search,
  } = result.data;

  const userId = req.user!.id;

  const where = {
    userId,

    ...(status ? { status } : {}),

    ...(severity ? { severity } : {}),

    ...(category ? { category } : {}),

    ...(search
      ? {
          OR: [
            {
              title: {
                contains: search,
                mode: "insensitive" as const,
              },
            },
            {
              description: {
                contains: search,
                mode: "insensitive" as const,
              },
            },
            {
              code: {
                contains: search,
                mode: "insensitive" as const,
              },
            },
          ],
        }
      : {}),
  };

  const skip = (page - 1) * limit;

  const [investigations, total] = await Promise.all([
    prisma.investigation.findMany({
      where,
      orderBy: {
        createdAt: "desc",
      },
      skip,
      take: limit,
      include: {
        _count: {
          select: {
            evidence: true,
            checks: true,
          },
        },
      },
    }),

    prisma.investigation.count({
      where,
    }),
  ]);

  const totalPages = Math.ceil(total / limit);

  return res.status(200).json({
    success: true,
    investigations,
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

// ==========================================
// GET ONE INVESTIGATION
// GET /api/investigations/:id
// ==========================================

router.get("/:id", requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const rawId = req.params.id;

const investigationId = Array.isArray(rawId)
  ? rawId[0]
  : rawId;

  const investigation = await prisma.investigation.findFirst({
    where: {
      id: investigationId,
      userId,
    },
    include: {
      evidence: {
        orderBy: {
          createdAt: "asc",
        },
      },
      checks: {
        orderBy: {
          position: "asc",
        },
      },
    },
  });

  if (!investigation) {
    return res.status(404).json({
      success: false,
      message: "Investigation not found.",
    });
  }

  return res.status(200).json({
    success: true,
    investigation,
  });
});

// ==========================================
// UPDATE INVESTIGATION
// PATCH /api/investigations/:id
// ==========================================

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
  const rawId = req.params.id;

const investigationId = Array.isArray(rawId)
  ? rawId[0]
  : rawId;

  // Check ownership before updating
  const existing = await prisma.investigation.findFirst({
    where: {
      id: investigationId,
      userId,
    },
    select: {
      id: true,
    },
  });

  if (!existing) {
    return res.status(404).json({
      success: false,
      message: "Investigation not found.",
    });
  }

  const updateData = {
    ...result.data,

    ...(result.data.status
      ? {
          resolvedAt:
            result.data.status === "Resolved"
              ? new Date()
              : null,
        }
      : {}),
  };

  const investigation = await prisma.investigation.update({
    where: {
      id: existing.id,
    },
    data: updateData,
    include: {
      _count: {
        select: {
          evidence: true,
          checks: true,
        },
      },
    },
  });

  return res.status(200).json({
    success: true,
    message: "Investigation updated successfully!",
    investigation,
  });
});

// ==========================================
// DELETE INVESTIGATION
// DELETE /api/investigations/:id
// ==========================================

router.delete("/:id", requireAuth, async (req, res) => {
  const userId = req.user!.id;
  const rawId = req.params.id;

const investigationId = Array.isArray(rawId)
  ? rawId[0]
  : rawId;

  const deleted = await prisma.investigation.deleteMany({
    where: {
      id: investigationId,
      userId,
    },
  });

  if (deleted.count === 0) {
    return res.status(404).json({
      success: false,
      message: "Investigation not found.",
    });
  }

  return res.status(200).json({
    success: true,
    message: "Investigation deleted successfully!",
  });
});

export default router;
