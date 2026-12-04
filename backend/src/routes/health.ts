import { Router } from "express";
import { getSupabasePublicClient } from "../lib/supabase.js";
import { getConfiguredFreeModel } from "../services/openrouter.service.js";

const router = Router();

router.get("/", async (_req, res) => {
  const supabase = getSupabasePublicClient();
  const { error } = await supabase
    .from("investigations")
    .select("id", { count: "exact", head: true });

  if (error) {
    return res.status(503).json({
      success: false,
      message: "Supabase connection check failed.",
      database: "error",
      error: error.message,
      timestamp: new Date().toISOString(),
    });
  }

  let openrouterModel: string | null = null;
  try {
    openrouterModel = getConfiguredFreeModel();
  } catch {
    openrouterModel = null;
  }

  return res.status(200).json({
    success: true,
    message: "RootTrace backend is running!",
    database: "connected",
    openrouterConfigured: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    openrouterModel,
    timestamp: new Date().toISOString(),
  });
});

export default router;
