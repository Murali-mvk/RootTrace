import { Router } from "express";
import { z } from "zod";
import { getSupabasePublicClient } from "../lib/supabase.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { setAuthCookie, clearAuthCookie } from "../utils/authCookie.js";
import { registerSchema, loginSchema } from "../schemas/auth.schema.js";

const router = Router();

const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  redirectTo: z.string().url().optional(),
});

const updateProfileSchema = z
  .object({
    full_name: z.string().trim().min(1).max(120).optional(),
    name: z.string().trim().min(1).max(120).optional(),
    avatar_url: z.string().url().max(500).optional().nullable(),
  })
  .refine(
    (data) =>
      data.full_name !== undefined ||
      data.name !== undefined ||
      data.avatar_url !== undefined,
    "Provide at least one profile field to update."
  );

// POST /api/auth/register
router.post("/register", async (req, res) => {
  const result = registerSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid registration details.",
      errors: result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  const { name, email, password } = result.data;
  const supabase = getSupabasePublicClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: name, name },
      emailRedirectTo: `${process.env.FRONTEND_URL || "http://localhost:5173"}`,
    },
  });

  if (error) {
    const status = error.message.toLowerCase().includes("already") ? 409 : 400;
    return res.status(status).json({
      success: false,
      message: error.message,
    });
  }

  if (data.session?.access_token) {
    setAuthCookie(res, data.session.access_token);
  }

  return res.status(201).json({
    success: true,
    message: data.session
      ? "Account created successfully!"
      : "Account created! Please check your email to verify your account.",
    requiresEmailVerification: !data.session,
    session: data.session,
    user: data.user
      ? {
          id: data.user.id,
          name,
          email: data.user.email ?? email,
        }
      : null,
  });
});

// POST /api/auth/login
router.post("/login", async (req, res) => {
  const result = loginSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid login details.",
      errors: result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  const { email, password } = result.data;
  const supabase = getSupabasePublicClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.session || !data.user) {
    return res.status(401).json({
      success: false,
      message: error?.message || "Invalid email or password.",
    });
  }

  setAuthCookie(res, data.session.access_token);

  const fullName =
    typeof data.user.user_metadata?.full_name === "string"
      ? data.user.user_metadata.full_name
      : typeof data.user.user_metadata?.name === "string"
        ? data.user.user_metadata.name
        : email.split("@")[0];

  return res.status(200).json({
    success: true,
    message: "Login successful!",
    session: data.session,
    user: {
      id: data.user.id,
      name: fullName,
      email: data.user.email ?? email,
    },
  });
});

// POST /api/auth/forgot-password
router.post("/forgot-password", async (req, res) => {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || "Invalid email address.",
    });
  }

  const supabase = getSupabasePublicClient();
  const redirectTo =
    parsed.data.redirectTo ||
    `${process.env.FRONTEND_URL || "http://localhost:5173"}`;

  const { error } = await supabase.auth.resetPasswordForEmail(
    parsed.data.email,
    { redirectTo }
  );

  if (error) {
    return res.status(400).json({
      success: false,
      message: error.message,
    });
  }

  return res.status(200).json({
    success: true,
    message: "Password reset email sent if an account exists.",
  });
});

// POST /api/auth/logout
router.post("/logout", (_req, res) => {
  clearAuthCookie(res);
  return res.status(200).json({
    success: true,
    message: "Logged out successfully!",
  });
});

// GET /api/auth/me
router.get("/me", requireAuth, async (req, res) => {
  const { data: profile } = await req.supabase!
    .from("profiles")
    .select("id, full_name, email, avatar_url, created_at, updated_at")
    .eq("id", req.user!.id)
    .maybeSingle();

  return res.status(200).json({
    success: true,
    user: {
      ...req.user,
      full_name: profile?.full_name ?? req.user!.name,
      avatar_url: profile?.avatar_url ?? null,
      created_at: profile?.created_at ?? null,
    },
  });
});

// PATCH /api/auth/profile
router.patch("/profile", requireAuth, async (req, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || "Invalid profile update.",
    });
  }

  const fullName = parsed.data.full_name ?? parsed.data.name;
  const updatePayload: Record<string, unknown> = {
    id: req.user!.id,
    email: req.user!.email,
    updated_at: new Date().toISOString(),
  };

  if (fullName !== undefined) updatePayload.full_name = fullName;
  if (parsed.data.avatar_url !== undefined) {
    updatePayload.avatar_url = parsed.data.avatar_url;
  }

  const { data: profile, error } = await req.supabase!
    .from("profiles")
    .upsert(updatePayload, { onConflict: "id" })
    .select("id, full_name, email, avatar_url, created_at, updated_at")
    .single();

  if (error) {
    return res.status(400).json({
      success: false,
      message: `Could not update profile: ${error.message}`,
    });
  }

  return res.status(200).json({
    success: true,
    message: "Profile updated successfully.",
    profile,
  });
});

export default router;
