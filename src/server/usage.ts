import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database, PlanTier } from "@/lib/supabase/database.types";
import { limitsFor } from "./plans";

export type MonthlyUsage = {
  used: number;
  limit: number | null;
  periodStart: Date;
  resetsAt: Date;
};

/** Usage resets on the first of each month, UTC. */
export function currentPeriod(now = new Date()) {
  const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const resetsAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { periodStart, resetsAt };
}

/**
 * Reads the user's AI usage for the current month from ai_usage_events.
 * The table is written only by the service role, so the count cannot be
 * tampered with from the client (spec 36). Enforcement lands with the AI
 * routes in later sprints.
 */
export async function getMonthlyUsage(
  supabase: SupabaseClient<Database>,
  userId: string,
  plan: PlanTier,
): Promise<MonthlyUsage> {
  const { periodStart, resetsAt } = currentPeriod();
  const { count, error } = await supabase
    .from("ai_usage_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", periodStart.toISOString());
  if (error) throw error;

  return { used: count ?? 0, limit: limitsFor(plan).aiRequestsPerMonth, periodStart, resetsAt };
}
