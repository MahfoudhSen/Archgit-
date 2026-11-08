import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GitHubClient } from "@/server/github/client";

const repo: Record<string, string> = {
  "src/app/login/page.tsx": 'import { signIn } from "../../lib/auth";',
  "src/lib/auth.ts": 'import { createClient } from "@supabase/supabase-js";\nconst password = "hunter2hunter2";',
  ".env.local": "SUPABASE_SERVICE_ROLE_KEY=super-secret",
};

function tarball(): Buffer {
  const dir = mkdtempSync(join(tmpdir(), "vp-analyze-"));
  for (const [path, text] of Object.entries(repo)) {
    const full = join(dir, "student-shop-abc123", path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text);
  }
  return execFileSync("tar", ["-czf", "-", "-C", dir, "student-shop-abc123"]);
}

const writes: { table: string; kind: string; values: Record<string, unknown> }[] = [];
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      insert: async (values: Record<string, unknown>) => {
        writes.push({ table, kind: "insert", values });
        return { error: null };
      },
      update: (values: Record<string, unknown>) => {
        writes.push({ table, kind: "update", values });
        const chain = { eq: () => chain, then: (resolve: (v: { error: null }) => void) => resolve({ error: null }) };
        return chain;
      },
    }),
  }),
}));

const archive = tarball();
const fetchImpl = vi.fn(async (input: string | URL | Request) => {
  const url = new URL(String(input));
  if (url.pathname === "/repos/student/shop/tarball/abc123") return new Response(new Uint8Array(archive), { status: 200 });
  return new Response("{}", { status: 404 });
});
vi.mock("@/server/github/connection", () => ({
  githubClientFor: async () => new GitHubClient("token", fetchImpl as unknown as typeof fetch),
}));

let used = 0;
vi.mock("@/server/usage", () => ({ getMonthlyUsage: async () => ({ used, limit: 50 }) }));

let aiConfigured = true;
const detailedPlan = {
  summary: "A small shop where students sign in.",
  groups: [{ id: "auth", label: "Sign-in" }],
  nodes: [
    { id: "login", label: "Login Page", type: "page", layer: "frontend", group: "", path: "src/app/login/page.tsx", description: "Signs in." },
    { id: "auth", label: "Auth Helper", type: "auth", layer: "backend", group: "auth", path: "src/lib/auth.ts", description: "Talks to Supabase." },
    { id: "supabase", label: "Supabase", type: "external", layer: "external", group: "", path: "", description: "Accounts." },
  ],
  edges: [
    { source: "login", target: "auth", relationship: "calls", label: "signs in via", evidencePath: "src/app/login/page.tsx", inferred: false },
    { source: "auth", target: "supabase", relationship: "authenticates", label: "authenticates", evidencePath: "src/lib/auth.ts", inferred: false },
  ],
};
const generate = vi.fn(async (_request: { messages: { content: string }[] }) => ({
  text: JSON.stringify(detailedPlan),
  model: "claude-test",
  usage: { inputTokens: 100, outputTokens: 20 },
  finishReason: "complete" as const,
}));
vi.mock("@/server/ai", () => ({
  siteMapModel: () => (aiConfigured ? { generate } : null),
}));

const { analyzeArchitecture } = await import("./analyze");

const input = {
  userId: "u1",
  plan: "free" as const,
  projectId: "p1",
  snapshotId: "s1",
  repoFullName: "student/shop",
  commitSha: "abc123",
  // What ingestion kept: the secret file was already filtered out.
  files: [
    { path: "src/app/login/page.tsx", sha: "1", size: 40, language: "TypeScript" },
    { path: "src/lib/auth.ts", sha: "2", size: 80, language: "TypeScript" },
  ],
  frameworks: [{ name: "Next.js", category: "fullstack" as const, evidence: "" }],
  languages: ["TypeScript"],
  stack: "Next.js + Supabase",
};

describe("analyzeArchitecture", () => {
  beforeEach(() => {
    writes.length = 0;
    used = 0;
    aiConfigured = true;
    generate.mockClear();
  });

  it("builds a detailed map, records usage and saves it", async () => {
    const outcome = await analyzeArchitecture(input);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.architecture.source).toBe("ai");
    expect(outcome.architecture.nodes.find((n) => n.id === "auth-helper")).toMatchObject({ group: "Sign-in", files: ["src/lib/auth.ts"] });
    expect(outcome.architecture.edges.map((e) => e.label)).toEqual(["signs in via", "authenticates"]);
    expect(outcome.architecture.generation).toEqual({ model: "claude-test", inputTokens: 100, outputTokens: 20, costUsd: null, paidBy: "site" });

    const sent = generate.mock.calls[0]![0].messages[0]!.content;
    expect(sent).toContain("src/lib/auth.ts");
    expect(sent).not.toContain("super-secret");
    expect(sent).not.toContain("hunter2");
    expect(sent).not.toContain(".env.local");

    expect(writes).toContainEqual(
      expect.objectContaining({ table: "ai_usage_events", values: expect.objectContaining({ request_type: "architecture_analysis", tokens_input: 100 }) }),
    );
    const saved = writes.find((w) => w.table === "projects")!.values;
    expect(saved.project_summary).toBe("A small shop where students sign in.");
    expect((saved.architecture_state as { version: number }).version).toBe(1);
  });

  it("skips AI when the monthly limit is used up", async () => {
    used = 50;
    const outcome = await analyzeArchitecture(input);
    expect(generate).not.toHaveBeenCalled();
    expect(outcome.ok && outcome.architecture.source).toBe("static");
    expect(outcome.ok && outcome.aiNote).toMatch(/used this month's AI actions/);
    expect(writes.some((w) => w.table === "ai_usage_events")).toBe(false);
  });

  it("falls back to code analysis when the AI call fails, and works without AI configured", async () => {
    generate.mockRejectedValueOnce(new Error("down"));
    const failed = await analyzeArchitecture(input);
    expect(failed.ok && failed.architecture.source).toBe("static");
    expect(failed.ok && failed.summary).toMatch(/^A Next\.js \+ Supabase application/);

    aiConfigured = false;
    const offline = await analyzeArchitecture(input);
    expect(offline.ok).toBe(true);
    expect(generate).toHaveBeenCalledTimes(1);
  });
});
