import "server-only";

import { mapCostUsd } from "@/lib/ai-pricing";
import { createAdminClient } from "@/lib/supabase/admin";
import { serverEnv } from "@/server/env";
import { EVENT_LABELS, type EventName } from "@/server/events";

/** Only the site owner(s) listed in ADMIN_EMAILS may see usage. */
export function isAdmin(email: string | null | undefined): boolean {
  if (!email) return false;
  return adminEmails(serverEnv().ADMIN_EMAILS).includes(email.trim().toLowerCase());
}

/**
 * The emails in ADMIN_EMAILS, however they were typed: separated by commas,
 * semicolons, spaces or new lines, with or without quotes, even with
 * "ADMIN_EMAILS=" pasted in front.
 */
export function adminEmails(value: string | undefined): string[] {
  return (value ?? "").toLowerCase().match(/[^\s,;"'<>=:]+@[^\s,;"'<>=:]+\.[a-z]{2,}/g) ?? [];
}

const DAY = 24 * 60 * 60 * 1000;
export const CHART_DAYS = 14;

export type UsageSummary = {
  people: { total: number; newThisWeek: number; activeThisWeek: number };
  maps: { projects: number; otherCodebases: number; analyses: number; analysesThisWeek: number; failedThisWeek: number };
  guests: { mapsLast24h: number; publicReposMapped: number; detailedMaps: number; recent: { repo: string; at: string; detailed: boolean }[] };
  notes: { written: number; pushed: number };
  ai: { requests: number; tokens: number; costUsd: number };
  daily: { day: string; signups: number; analyses: number; guestMaps: number }[];
  /** False until the activity log table exists. */
  activity: {
    available: boolean;
    thisWeek: { name: EventName; label: string; count: number; guests: number }[];
    recent: { label: string; signedIn: boolean; repo: string | null; detail: string | null; at: string }[];
  };
};

const labelFor = (name: string) => EVENT_LABELS[name as EventName] ?? name;

/**
 * Counts only: no names, emails or private repository names. Public
 * repositories guests mapped are listed, since they're public already.
 */
export async function getUsageSummary(now = new Date()): Promise<UsageSummary> {
  const admin = createAdminClient();
  const weekAgo = new Date(now.getTime() - 7 * DAY).toISOString();
  const dayAgo = new Date(now.getTime() - DAY).toISOString();
  const chartStart = new Date(now.getTime() - (CHART_DAYS - 1) * DAY);
  chartStart.setUTCHours(0, 0, 0, 0);
  const since = chartStart.toISOString();
  const count = { count: "exact" as const, head: true };

  const [
    people,
    newPeople,
    projects,
    external,
    analyses,
    weekAnalyses,
    failed,
    guest24h,
    publicMaps,
    notes,
    pushed,
    aiEvents,
    recentProfiles,
    recentSnapshots,
    recentGuestMaps,
    activeRows,
    weekEvents,
    recentEvents,
  ] = await Promise.all([
    admin.from("profiles").select("id", count),
    admin.from("profiles").select("id", count).gte("created_at", weekAgo),
    admin.from("projects").select("id", count).eq("is_external", false),
    admin.from("projects").select("id", count).eq("is_external", true),
    admin.from("repository_snapshots").select("id", count),
    admin.from("repository_snapshots").select("id", count).gte("created_at", weekAgo),
    admin.from("repository_snapshots").select("id", count).gte("created_at", weekAgo).eq("status", "failed"),
    admin.from("guest_map_requests").select("id", count).gte("created_at", dayAgo),
    admin.from("public_repo_maps").select("repo_full_name, updated_at, architecture").order("updated_at", { ascending: false }).limit(500),
    admin.from("project_notes").select("id", count),
    admin.from("project_notes").select("id", count).not("pushed_at", "is", null),
    admin.from("ai_usage_events").select("model, tokens_input, tokens_output").limit(5000),
    admin.from("profiles").select("created_at").gte("created_at", since).limit(5000),
    admin.from("repository_snapshots").select("created_at").gte("created_at", since).limit(5000),
    admin.from("public_repo_maps").select("updated_at").gte("updated_at", since).limit(5000),
    admin.from("repository_snapshots").select("user_id").gte("created_at", weekAgo).limit(5000),
    admin.from("site_events").select("name, signed_in").gte("created_at", weekAgo).limit(20000),
    admin.from("site_events").select("name, signed_in, repo, detail, created_at").order("created_at", { ascending: false }).limit(60),
  ]);

  const weekly = new Map<string, { count: number; guests: number }>();
  for (const e of weekEvents.data ?? []) {
    const entry = weekly.get(e.name) ?? { count: 0, guests: 0 };
    entry.count += 1;
    if (!e.signed_in) entry.guests += 1;
    weekly.set(e.name, entry);
  }
  const activity = {
    available: !weekEvents.error && !recentEvents.error,
    thisWeek: (Object.keys(EVENT_LABELS) as EventName[])
      .filter((name) => weekly.has(name))
      .map((name) => ({ name, label: EVENT_LABELS[name], ...weekly.get(name)! })),
    recent: (recentEvents.data ?? []).map((e) => ({
      label: labelFor(e.name),
      signedIn: e.signed_in,
      repo: e.repo,
      detail: e.detail,
      at: e.created_at,
    })),
  };

  const maps = publicMaps.data ?? [];
  const detailed = (row: { architecture: unknown }) =>
    Boolean(row.architecture && typeof row.architecture === "object" && (row.architecture as { source?: string }).source === "ai");

  const ai = (aiEvents.data ?? []).reduce(
    (sum, e) => ({
      requests: sum.requests + 1,
      tokens: sum.tokens + e.tokens_input + e.tokens_output,
      costUsd: sum.costUsd + (mapCostUsd(e.model ?? "", { inputTokens: e.tokens_input, outputTokens: e.tokens_output }) ?? 0),
    }),
    { requests: 0, tokens: 0, costUsd: 0 },
  );

  const days = Array.from({ length: CHART_DAYS }, (_, i) => new Date(chartStart.getTime() + i * DAY).toISOString().slice(0, 10));
  const tally = (stamps: string[]) => {
    const counts = new Map<string, number>();
    for (const at of stamps) counts.set(at.slice(0, 10), (counts.get(at.slice(0, 10)) ?? 0) + 1);
    return counts;
  };
  const signups = tally((recentProfiles.data ?? []).map((r) => r.created_at));
  const runs = tally((recentSnapshots.data ?? []).map((r) => r.created_at));
  const guestRuns = tally((recentGuestMaps.data ?? []).map((r) => r.updated_at));

  return {
    people: {
      total: people.count ?? 0,
      newThisWeek: newPeople.count ?? 0,
      activeThisWeek: new Set((activeRows.data ?? []).map((r) => r.user_id)).size,
    },
    maps: {
      projects: projects.count ?? 0,
      otherCodebases: external.count ?? 0,
      analyses: analyses.count ?? 0,
      analysesThisWeek: weekAnalyses.count ?? 0,
      failedThisWeek: failed.count ?? 0,
    },
    guests: {
      mapsLast24h: guest24h.count ?? 0,
      publicReposMapped: maps.length,
      detailedMaps: maps.filter(detailed).length,
      recent: maps.slice(0, 12).map((row) => ({ repo: row.repo_full_name, at: row.updated_at, detailed: detailed(row) })),
    },
    notes: { written: notes.count ?? 0, pushed: pushed.count ?? 0 },
    ai,
    daily: days.map((day) => ({ day, signups: signups.get(day) ?? 0, analyses: runs.get(day) ?? 0, guestMaps: guestRuns.get(day) ?? 0 })),
    activity,
  };
}
