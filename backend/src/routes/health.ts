import { Router } from "express";
import { getSupabasePublicClient } from "../lib/supabase.js";
import { getConfiguredFreeModel } from "../services/openrouter.service.js";

const router = Router();
const HEALTH_DB_TIMEOUT_MS = 3000;

async function checkSupabaseWithTimeout(): Promise<{
  connected: boolean;
  status: "connected" | "timeout" | "error";
  errorMessage?: string;
}> {
  let supabase;
  try {
    supabase = getSupabasePublicClient();
  } catch (err) {
    return {
      connected: false,
      status: "error",
      errorMessage:
        err instanceof Error ? err.message : "Supabase configuration missing.",
    };
  }

  const timeoutPromise = new Promise<{
    connected: false;
    status: "timeout";
    errorMessage: string;
  }>((resolve) => {
    setTimeout(() => {
      resolve({
        connected: false,
        status: "timeout",
        errorMessage: `Supabase health check timed out after ${HEALTH_DB_TIMEOUT_MS}ms.`,
      });
    }, HEALTH_DB_TIMEOUT_MS).unref();
  });

  const queryPromise = (async () => {
    try {
      const { error } = await supabase
        .from("investigations")
        .select("id", { count: "exact", head: true });

      if (error) {
        return {
          connected: false as const,
          status: "error" as const,
          errorMessage: error.message,
        };
      }

      return {
        connected: true as const,
        status: "connected" as const,
      };
    } catch (err) {
      return {
        connected: false as const,
        status: "error" as const,
        errorMessage:
          err instanceof Error ? err.message : "Database query failed.",
      };
    }
  })();

  return Promise.race([queryPromise, timeoutPromise]);
}

// Liveness endpoint (fast, no external DB dependency)
router.get("/live", (_req, res) => {
  return res.status(200).json({
    success: true,
    status: "alive",
    service: "RootTrace backend",
    timestamp: new Date().toISOString(),
  });
});

// Readiness endpoint (checks Supabase connectivity with bounded timeout)
router.get("/", async (_req, res) => {
  const dbCheck = await checkSupabaseWithTimeout();

  let openrouterModel: string | null = null;
  try {
    openrouterModel = getConfiguredFreeModel();
  } catch {
    openrouterModel = null;
  }

  const payload = {
    success: dbCheck.connected,
    message: dbCheck.connected
      ? "RootTrace backend is running!"
      : "RootTrace backend is alive, but Supabase readiness check failed.",
    database: dbCheck.status,
    ...(dbCheck.errorMessage ? { error: dbCheck.errorMessage } : {}),
    openrouterConfigured: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    openrouterModel,
    timestamp: new Date().toISOString(),
  };

  return res.status(dbCheck.connected ? 200 : 503).json(payload);
});

export default router;
