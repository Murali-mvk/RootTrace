import type { SupabaseClient } from "@supabase/supabase-js";

export async function logActivity(
  supabase: SupabaseClient,
  userId: string,
  action: string,
  investigationId?: string | null,
  details: Record<string, unknown> = {}
): Promise<void> {
  try {
    await supabase.from("activity_logs").insert({
      user_id: userId,
      investigation_id: investigationId ?? null,
      action,
      details,
    });
  } catch (error) {
    console.error("Failed to write activity log:", error);
  }
}

