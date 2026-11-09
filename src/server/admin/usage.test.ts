import { afterEach, describe, expect, it, vi } from "vitest";

const rows: Record<string, Record<string, unknown>[]> = {
  profiles: [{ id: "a", created_at: "2026-11-08T10:00:00Z" }, { id: "b", created_at: "2026-10-01T10:00:00Z" }],
  projects: [{ id: "p1", is_external: false }, { id: "p2", is_external: true }],
  repository_snapshots: [
    { id: "s1", user_id: "a", status: "completed", created_at: "2026-11-07T10:00:00Z" },
    { id: "s2", user_id: "a", status: "failed", created_at: "2026-11-08T09:00:00Z" },
  ],
  guest_map_requests: [{ id: 1, created_at: "2026-11-08T08:00:00Z" }],
  public_repo_maps: [
    { repo_full_name: "pallets/flask", updated_at: "2026-11-08T07:00:00Z", architecture: { source: "ai" } },
    { repo_full_name: "fastapi/fastapi", updated_at: "2026-11-06T07:00:00Z", architecture: { source: "static" } },
  ],
  project_notes: [{ id: "n1", pushed_at: "2026-11-08T07:00:00Z" }, { id: "n2", pushed_at: null }],
  ai_usage_events: [{ model: "claude-haiku-5-5", tokens_input: 40_000, tokens_output: 6_000 }],
};

/** Applies the same filters the module uses, over the rows above. */
function table(name: string) {
  let list = rows[name] ?? [];
  let head = false;
  const builder = {
    select: (_cols: string, opts?: { head?: boolean }) => ((head = Boolean(opts?.head)), builder),
    eq: (col: string, value: unknown) => ((list = list.filter((r) => r[col] === value)), builder),
    gte: (col: string, value: string) => ((list = list.filter((r) => String(r[col]) >= value)), builder),
    not: (col: string) => ((list = list.filter((r) => r[col] !== null)), builder),
    order: () => builder,
    limit: () => builder,
    then: (resolve: (v: unknown) => void) => resolve(head ? { count: list.length, data: null } : { data: list, count: null }),
  };
  return builder;
}

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: table }) }));

afterEach(() => vi.unstubAllEnvs());

describe("usage", () => {
  it("lets only listed emails in", async () => {
    vi.stubEnv("ADMIN_EMAILS", "Owner@Example.com, other@example.com");
    const { isAdmin } = await import("./usage");
    expect(isAdmin("owner@example.com")).toBe(true);
    expect(isAdmin("someone@example.com")).toBe(false);
    expect(isAdmin(null)).toBe(false);
  });

  it("counts activity without personal details", async () => {
    const { getUsageSummary } = await import("./usage");
    const usage = await getUsageSummary(new Date("2026-11-08T12:00:00Z"));
    expect(usage.people).toEqual({ total: 2, newThisWeek: 1, activeThisWeek: 1 });
    expect(usage.maps).toEqual({ projects: 1, otherCodebases: 1, analyses: 2, analysesThisWeek: 2, failedThisWeek: 1 });
    expect(usage.guests).toMatchObject({ mapsLast24h: 1, publicReposMapped: 2, detailedMaps: 1 });
    expect(usage.guests.recent[0]).toEqual({ repo: "pallets/flask", at: "2026-11-08T07:00:00Z", detailed: true });
    expect(usage.notes).toEqual({ written: 2, pushed: 1 });
    expect(usage.ai.costUsd).toBeCloseTo(0.007, 6);
    expect(usage.daily).toHaveLength(14);
    expect(usage.daily.at(-1)).toEqual({ day: "2026-11-08", signups: 1, analyses: 1, guestMaps: 1 });
    expect(JSON.stringify(usage)).not.toMatch(/@|user_id/);
  });
});
