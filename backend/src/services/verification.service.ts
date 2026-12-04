import type { SupabaseClient } from "@supabase/supabase-js";
import type { AnalysisResult } from "../schemas/analysis.schema.js";

export interface VerificationStepRow {
  id: string;
  solution_id: string;
  user_id: string;
  description: string;
  is_completed: boolean;
  completed_at: string | null;
  created_at: string;
}

export async function ensureDefaultSolutionForInvestigation(
  supabase: SupabaseClient,
  investigationId: string,
  userId: string
): Promise<string> {
  const { data: existing } = await supabase
    .from("solutions")
    .select("id")
    .eq("investigation_id", investigationId)
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (existing?.id) {
    return existing.id as string;
  }

  const { data: created, error } = await supabase
    .from("solutions")
    .insert({
      investigation_id: investigationId,
      user_id: userId,
      title: "Investigation verification plan",
      description: "Verification checklist for confirming the root cause and fix.",
      status: "suggested",
    })
    .select("id")
    .single();

  if (error || !created?.id) {
    throw new Error(
      `Failed to create solution for verification steps: ${error?.message ?? "unknown error"}`
    );
  }

  return created.id as string;
}

export async function createVerificationChecks(
  supabase: SupabaseClient,
  investigationId: string,
  userId: string,
  analysis: AnalysisResult
): Promise<VerificationStepRow[]> {
  const steps = analysis.verificationSteps;
  if (!steps || steps.length === 0) {
    return [];
  }

  const existing = await getVerificationChecks(supabase, investigationId);
  if (existing.length > 0) {
    return existing;
  }

  const solutionId = await ensureDefaultSolutionForInvestigation(
    supabase,
    investigationId,
    userId
  );

  const rowsToInsert = steps.map((description) => ({
    solution_id: solutionId,
    user_id: userId,
    description,
    is_completed: false,
  }));

  const { data, error } = await supabase
    .from("verification_steps")
    .insert(rowsToInsert)
    .select("*");

  if (error) {
    throw new Error(`Failed to save verification steps: ${error.message}`);
  }

  return (data ?? []) as VerificationStepRow[];
}

export async function getVerificationChecks(
  supabase: SupabaseClient,
  investigationId: string
): Promise<VerificationStepRow[]> {
  const { data: solutions, error: solError } = await supabase
    .from("solutions")
    .select("id")
    .eq("investigation_id", investigationId);

  if (solError) {
    throw new Error(`Failed to fetch solutions: ${solError.message}`);
  }

  const solutionIds = (solutions ?? []).map((s) => s.id as string);
  if (solutionIds.length === 0) {
    return [];
  }

  const { data: steps, error: stepError } = await supabase
    .from("verification_steps")
    .select("*")
    .in("solution_id", solutionIds)
    .order("created_at", { ascending: true });

  if (stepError) {
    throw new Error(`Failed to fetch verification steps: ${stepError.message}`);
  }

  return (steps ?? []) as VerificationStepRow[];
}

export async function updateVerificationCheck(
  supabase: SupabaseClient,
  investigationId: string,
  stepId: string,
  isCompleted: boolean
): Promise<VerificationStepRow | null> {
  const checks = await getVerificationChecks(supabase, investigationId);
  const target = checks.find((step) => step.id === stepId);
  if (!target) {
    return null;
  }

  const { data, error } = await supabase
    .from("verification_steps")
    .update({
      is_completed: isCompleted,
      completed_at: isCompleted ? new Date().toISOString() : null,
    })
    .eq("id", stepId)
    .select("*")
    .single();

  if (error) {
    throw new Error(`Failed to update verification step: ${error.message}`);
  }

  return data as VerificationStepRow;
}

export async function getVerificationProgress(
  supabase: SupabaseClient,
  investigationId: string
) {
  const checks = await getVerificationChecks(supabase, investigationId);
  const total = checks.length;
  const completed = checks.filter((c) => c.is_completed).length;
  const remaining = total - completed;
  const percentage = total === 0 ? 0 : Math.round((completed / total) * 100);

  return {
    total,
    completed,
    remaining,
    percentage,
    allCompleted: total > 0 && completed === total,
  };
}
