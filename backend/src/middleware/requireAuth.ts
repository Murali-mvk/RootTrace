import type { Request, Response, NextFunction } from "express";
import {
  createUserSupabaseClient,
  getSupabasePublicClient,
} from "../lib/supabase.js";

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }

  const cookieToken = req.cookies?.roottrace_token;
  if (typeof cookieToken === "string" && cookieToken.trim().length > 0) {
    return cookieToken.trim();
  }

  return null;
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const token = extractToken(req);

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Authentication required. Please log in.",
    });
  }

  try {
    const supabasePublic = getSupabasePublicClient();
    const { data, error } = await supabasePublic.auth.getUser(token);

    if (error || !data.user) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired authentication token.",
      });
    }

    const authUser = data.user;
    const email = authUser.email ?? "";
    const metaName =
      typeof authUser.user_metadata?.full_name === "string"
        ? authUser.user_metadata.full_name
        : typeof authUser.user_metadata?.name === "string"
          ? authUser.user_metadata.name
          : email.split("@")[0] || "RootTrace User";

    const userClient = createUserSupabaseClient(token);

    // Ensure profile exists for the authenticated user (RLS: id = auth.uid())
    const { data: existingProfile } = await userClient
      .from("profiles")
      .select("id, full_name, email")
      .eq("id", authUser.id)
      .maybeSingle();

    let displayName = existingProfile?.full_name || metaName;

    if (!existingProfile) {
      const { data: inserted } = await userClient
        .from("profiles")
        .upsert(
          {
            id: authUser.id,
            full_name: metaName,
            email,
          },
          { onConflict: "id" }
        )
        .select("full_name")
        .maybeSingle();

      if (inserted?.full_name) {
        displayName = inserted.full_name;
      }
    }

    req.user = {
      id: authUser.id,
      name: displayName,
      email,
    };
    req.accessToken = token;
    req.supabase = userClient;

    return next();
  } catch (err) {
    console.error("Auth verification error:", err);
    return res.status(401).json({
      success: false,
      message: "Authentication verification failed.",
    });
  }
}
