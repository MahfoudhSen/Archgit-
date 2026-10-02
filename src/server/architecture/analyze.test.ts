import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GitHubClient } from "@/server/github/client";
import type { ArchitectureBrief } from "@/server/ai/provider";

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
const analyzeRepository = vi.fn(async (brief: ArchitectureBrief) => ({
  summary: "A small shop where students sign in.",
  nodes: brief.nodes.map((n) => ({ id: n.id, name: `${n.name}!`, description: "Explained.", concepts: ["Authentication"] })),
  model: "claude-test",
  usage: { inputTokens: 100, outputTokens: 20 },
}));
vi.mock("@/server/ai", () => ({
  isAIConfigured: () => aiConfigured,
  getAIProvider: () => ({ analyzeRepository }),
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
    analyzeRepository.mockClear();
  });

  it("builds the map, adds AI descriptions, records usage and saves it", async () => {
    const outcome = await analyzeArchitecture(input);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.architecture.source).toBe("static+ai");
    expect(outcome.architecture.nodes.find((n) => n.id === "auth:core")?.name).toBe("Auth service!");
    expect(outcome.architecture.edges.map((e) => e.id)).toContain("page:login->auth:core");

    const brief = analyzeRepository.mock.calls[0]![0];
    const sent = JSON.stringify(brief);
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
    expect(analyzeRepository).not.toHaveBeenCalled();
    expect(outcome.ok && outcome.architecture.source).toBe("static");
    expect(outcome.ok && outcome.aiNote).toMatch(/used this month's AI actions/);
    expect(writes.some((w) => w.table === "ai_usage_events")).toBe(false);
  });

  it("falls back to code analysis when the AI call fails, and works without AI configured", async () => {
    analyzeRepository.mockRejectedValueOnce(new Error("down"));
    const failed = await analyzeArchitecture(input);
    expect(failed.ok && failed.architecture.source).toBe("static");
    expect(failed.ok && failed.summary).toMatch(/^A Next\.js \+ Supabase application/);

    aiConfigured = false;
    const offline = await analyzeArchitecture(input);
    expect(offline.ok).toBe(true);
    expect(analyzeRepository).toHaveBeenCalledTimes(1);
  });
});
