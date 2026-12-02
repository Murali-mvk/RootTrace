
import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { getDashboardStats } from "../services/dashboard.service.js";

const router = Router();

// Every dashboard request requires authentication.
router.get("/", requireAuth, async (req, res) => {
  const userId = req.user!.id;

  const dashboard = await getDashboardStats(userId);

  res.status(200).json({
    success: true,
    message: "Dashboard statistics fetched successfully",
    data: dashboard
  });
});

export default router;
