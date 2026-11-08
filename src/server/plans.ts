import "server-only";

import type { PlanTier } from "@/lib/supabase/database.types";

/**
 * Central plan configuration (spec 32, 36, 46). Every limit in the app reads
 * from here, server-side. Never copy these numbers into client code: pages
 * receive the resolved values from the server.
 *
 * `null` means unlimited.
 */
export type PlanLimits = {
  label: string;
  maxProjects: number | null;
  aiRequestsPerMonth: number | null;
  /** Size of the files at the analyzed commit, not the whole git history. */
  maxRepoSizeMb: number;
  maxFilesAnalyzed: number;
  maxFileSizeKb: number;
  maxMessageChars: number;
};

export const PLAN_LIMITS: Record<PlanTier, PlanLimits> = {
  free: {
    label: "Free",
    maxProjects: null,
    aiRequestsPerMonth: 50,
    maxRepoSizeMb: 300,
    maxFilesAnalyzed: 500,
    maxFileSizeKb: 256,
    maxMessageChars: 8_000,
  },
  pro: {
    label: "Pro",
    maxProjects: null,
    aiRequestsPerMonth: 1_000,
    maxRepoSizeMb: 1_000,
    maxFilesAnalyzed: 5_000,
    maxFileSizeKb: 1_024,
    maxMessageChars: 32_000,
  },
};

export function limitsFor(plan: PlanTier | null | undefined): PlanLimits {
  return PLAN_LIMITS[plan ?? "free"] ?? PLAN_LIMITS.free;
}
