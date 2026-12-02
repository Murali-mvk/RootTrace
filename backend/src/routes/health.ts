
import { Router } from "express";
import { prisma } from "../lib/prisma.js";

const router = Router();

router.get("/", async (req, res) => {
  await prisma.$queryRaw`SELECT 1`;

  return res.status(200).json({
    success: true,
    message: "RootTrace backend is running!",
    database: "connected",
    timestamp: new Date().toISOString(),
  });
});

export default router;
