import type { SupabaseClient } from "@supabase/supabase-js";

export async function getDashboardStats(
  supabase: SupabaseClient,
  userId: string
) {
  const { data: investigations, error } = await supabase
    .from("investigations")
    .select(
      "id, code, title, category, severity, language, status, created_at, updated_at, resolved_at, root_cause"
    )
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to load dashboard stats: ${error.message}`);
  }

  const rows = investigations ?? [];
  const totalInvestigations = rows.length;
  const activeInvestigations = rows.filter(
    (item) => item.status === "active"
  ).length;
  const resolvedInvestigations = rows.filter(
    (item) => item.status === "resolved"
  ).length;
  const archivedInvestigations = rows.filter(
    (item) => item.status === "archived"
  ).length;

  const severityBreakdown = {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0,
  };

  for (const row of rows) {
    const sev = row.severity as keyof typeof severityBreakdown;
    if (sev in severityBreakdown) {
      severityBreakdown[sev] += 1;
    }
  }

  const resolutionRate =
    totalInvestigations === 0
      ? 0
      : Number(
          ((resolvedInvestigations / totalInvestigations) * 100).toFixed(2)
        );

  const resolvedWithTime = rows.filter(
    (item) => item.status === "resolved" && item.resolved_at
  );

  let averageResolutionTimeHours = 0;
  if (resolvedWithTime.length > 0) {
    const totalMs = resolvedWithTime.reduce((sum, item) => {
      const start = new Date(item.created_at).getTime();
      const end = new Date(item.resolved_at as string).getTime();
      return sum + Math.max(0, end - start);
    }, 0);
    averageResolutionTimeHours = Number(
      (totalMs / resolvedWithTime.length / (1000 * 60 * 60)).toFixed(2)
    );
  }

  const { data: activityLogs } = await supabase
    .from("activity_logs")
    .select("id, investigation_id, action, details, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(10);

  return {
    overview: {
      totalInvestigations,
      activeInvestigations,
      resolvedInvestigations,
      archivedInvestigations,
      resolutionRate,
    },
    severityBreakdown,
    recentInvestigations: rows.slice(0, 5),
    recentActivity: activityLogs ?? [],
    resolutionStats: {
      averageResolutionTimeHours,
      averageResolutionTimeDays: Number(
        (averageResolutionTimeHours / 24).toFixed(2)
      ),
      resolvedCount: resolvedWithTime.length,
    },
  };
}
