import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { getDashboardStats } from "../services/dashboard.service.js";

const router = Router();

router.get("/", requireAuth, async (req, res, next) => {
  try {
    const dashboard = await getDashboardStats(req.supabase!, req.user!.id);
    return res.status(200).json({
      success: true,
      message: "Dashboard statistics fetched successfully",
      data: dashboard,
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
