import { beforeEach, describe, expect, it, vi } from "vitest";

import { GitHubClient } from "@/server/github/client";

// In-memory stand-in for the service-role Supabase client: records writes.
type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};

function table(name: string) {
  db[name] ??= [];
  const rows = db[name]!;
  let filters: [string, unknown][] = [];
  let pending: { kind: "insert" | "update" | "delete" | "select"; values?: Row | Row[] } = { kind: "select" };
  const matches = (row: Row) => filters.every(([k, v]) => (Array.isArray(v) ? v.includes(row[k]) : row[k] === v));
  const builder = {
    insert(values: Row | Row[]) {
      pending = { kind: "insert", values };
      const list = (Array.isArray(values) ? values : [values]).map((v) => ({ id: `id-${rows.length + 1}`, ...v }));
      rows.push(...list);
      pending.values = list;
      return builder;
    },
    update(values: Row) {
      pending = { kind: "update", values };
      return builder;
    },
    delete() {
      pending = { kind: "delete" };
      return builder;
    },
    select() {
      return builder;
    },
    eq(k: string, v: unknown) {
      filters.push([k, v]);
      return builder;
    },
    in(k: string, v: unknown[]) {
      filters.push([k, v]);
      return builder;
    },
    order() {
      return builder;
    },
    range() {
      return builder;
    },
    single() {
      const values = pending.values as Row[];
      return Promise.resolve({ data: values[0], error: null });
    },
    then(resolve: (value: { data: unknown; error: null }) => void) {
      if (pending.kind === "update") rows.filter(matches).forEach((row) => Object.assign(row, pending.values));
      if (pending.kind === "delete") {
        const keep = rows.filter((row) => !matches(row));
        rows.length = 0;
        rows.push(...keep);
      }
      const data = pending.kind === "select" ? [] : null;
      filters = [];
      resolve({ data, error: null });
    },
  };
  return builder;
}

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: table }) }));

const files: Record<string, string> = {
  "package.json": JSON.stringify({ dependencies: { next: "16.0.0", react: "19", "@supabase/supabase-js": "2" } }),
  "src/app/page.tsx": "export default function Page() {}",
  "src/lib/db.ts": "export const db = 1",
  ".env.local": "SECRET=1",
  "node_modules/next/index.js": "",
};

function fakeGitHub(options: { sizeKb?: number; extraBytes?: number; extraFiles?: number } = {}) {
  const fetchImpl = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (url.pathname === "/repos/student/shop") {
      return json({ id: 7, full_name: "student/shop", name: "shop", html_url: "https://github.com/student/shop", default_branch: "main", language: "TypeScript", size: options.sizeKb ?? 300 });
    }
    if (url.pathname === "/repos/student/shop/branches/main") return json({ name: "main", commit: { sha: "abc123" } });
    if (url.pathname === "/repos/student/shop/git/trees/abc123") {
      return json({
        sha: "abc123",
        truncated: false,
        tree: [
          ...Object.entries(files).map(([path, text]) => ({ path, mode: "100644", type: "blob", sha: `sha-${path}`, size: text.length })),
          ...(options.extraBytes ? [{ path: "data/huge.csv", mode: "100644", type: "blob", sha: "sha-huge", size: options.extraBytes }] : []),
          ...Array.from({ length: options.extraFiles ?? 0 }, (_, i) => ({ path: `src/gen/m${i}.ts`, mode: "100644", type: "blob", sha: `g${i}`, size: 200 * 1024 })),
          ...(options.extraFiles ? [{ path: "data/blob.bin", mode: "100644", type: "blob", sha: "b", size: 400 * 1024 * 1024 }] : []),
        ],
      });
    }
    const content = url.pathname.match(/^\/repos\/student\/shop\/contents\/(.+)$/);
    if (content) {
      const path = decodeURIComponent(content[1]!);
      if (path.includes(".env")) throw new Error("secret file was requested");
      return new Response(files[path] ?? "", { status: files[path] ? 200 : 404 });
    }
    return new Response("{}", { status: 404 });
  });
  return { client: new GitHubClient("token", fetchImpl as unknown as typeof fetch), fetchImpl };
}

let github = fakeGitHub();
vi.mock("@/server/github/connection", () => ({ githubClientFor: async () => github.client }));

const { ingestRepository } = await import("./ingest");

const project = { id: "p1", github_repo_full_name: "student/shop", default_branch: "main", ignore_patterns: [] };

describe("ingestRepository", () => {
  beforeEach(() => {
    for (const key of Object.keys(db)) delete db[key];
    db.projects = [{ id: "p1", user_id: "u1" }];
    github = fakeGitHub();
  });

  it("ingests source files, skips secrets, detects the stack and updates the project", async () => {
    const result = await ingestRepository({ userId: "u1", plan: "free", project });
    expect(result).toMatchObject({
      ok: true,
      fileCount: 3,
      skippedSecretCount: 1,
      language: "TypeScript",
      stack: "Next.js + Supabase",
    });
    expect(db.repository_files!.map((f) => f.path).sort()).toEqual(["package.json", "src/app/page.tsx", "src/lib/db.ts"]);
    expect(db.repository_snapshots![0]).toMatchObject({ status: "completed", commit_sha: "abc123", skipped_secret_count: 1 });
    expect(db.projects![0]).toMatchObject({ language: "TypeScript", framework: "Next.js + Supabase" });
    // The secret file's contents were never requested.
    const urls = github.fetchImpl.mock.calls.map(([u]) => String(u));
    expect(urls.some((u) => u.includes(".env"))).toBe(false);
  });

  it("accepts a huge repository whose code is small, and reports its size for reading", async () => {
    github = fakeGitHub({ extraBytes: 1500 * 1024 * 1024 });
    const result = await ingestRepository({ userId: "u1", plan: "free", project });
    expect(result.ok).toBe(true);
    expect(result.ok && result.details.repoBytes).toBeGreaterThan(1500 * 1024 * 1024);
  });

  it("refuses repositories whose code alone is too big", async () => {
    github = fakeGitHub({ extraFiles: 450 });
    const result = await ingestRepository({ userId: "u1", plan: "free", project });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/code alone is too big/);
    expect(db.repository_snapshots![0]).toMatchObject({ status: "failed" });
    expect(db.repository_files ?? []).toHaveLength(0);
  });

  it("measures the current files, not the git history", async () => {
    github = fakeGitHub({ sizeKb: 428 * 1024 });
    const result = await ingestRepository({ userId: "u1", plan: "free", project });
    expect(result.ok).toBe(true);
  });

  it("reports GitHub errors in plain language", async () => {
    const result = await ingestRepository({
      userId: "u1",
      plan: "free",
      project: { ...project, github_repo_full_name: "student/missing" },
    });
    expect(result).toEqual({ ok: false, error: "Not found on GitHub, or your account can't access it." });
  });
});
