import { describe, expect, it, vi } from "vitest";
import { gzipSync } from "node:zlib";

import { GitHubError } from "@/server/github/client";
import { getPublicMap, type MapCache } from "./public-map";

function tarEntry(path: string, text: string) {
  const header = Buffer.alloc(512);
  header.write(`root-abc/${path}`, 0);
  header.write("0000644\0", 100);
  header.write("0000000\0", 108);
  header.write("0000000\0", 116);
  const body = Buffer.from(text);
  header.write(`${body.length.toString(8).padStart(11, "0")}\0`, 124);
  header.write("00000000000\0", 136);
  header.write("        ", 148);
  header.write("0", 156);
  let sum = 0;
  for (const byte of header) sum += byte;
  header.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
  return Buffer.concat([header, body, Buffer.alloc((512 - (body.length % 512)) % 512)]);
}

const repo = { id: 1, full_name: "o/r", name: "r", private: false, html_url: "https://github.com/o/r", default_branch: "main", size: 100 };

function setup(overrides: Record<string, unknown> = {}) {
  const archive = gzipSync(Buffer.concat([tarEntry("app/page.tsx", "export default function P() {}"), Buffer.alloc(1024)]));
  const github = {
    getRepo: vi.fn().mockResolvedValue({ ...repo, ...overrides }),
    getBranch: vi.fn().mockResolvedValue({ name: "main", commit: { sha: "abc" }, protected: false }),
    getTree: vi.fn().mockResolvedValue({ sha: "abc", truncated: false, tree: [{ path: "app/page.tsx", mode: "100644", type: "blob", sha: "1", size: 30 }] }),
    getFileText: vi.fn().mockResolvedValue(""),
    downloadTarball: vi.fn().mockResolvedValue(new Response(archive).body),
  };
  const cache: MapCache = { get: vi.fn().mockResolvedValue(null), put: vi.fn().mockResolvedValue(undefined) };
  return { github, cache };
}
const link = { fullName: "o/r", branch: null };

describe("getPublicMap", () => {
  it("maps a public repository and caches it by commit", async () => {
    const { github, cache } = setup();
    const result = await getPublicMap(link, { github: github as never, cache, allowNewAnalysis: () => true });
    expect(result).toMatchObject({ ok: true, repo: "o/r", branch: "main" });
    expect(cache.put).toHaveBeenCalledWith("o/r", "main", "abc", expect.anything(), expect.any(String));
  });

  it("refuses private repositories before reading anything", async () => {
    const { github, cache } = setup({ private: true });
    const result = await getPublicMap(link, { github: github as never, cache, allowNewAnalysis: () => true });
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("public") });
    expect(github.getTree).not.toHaveBeenCalled();
    expect(github.downloadTarball).not.toHaveBeenCalled();
  });

  it("maps a huge, mostly-data repository by reading its code file by file", async () => {
    const { github, cache } = setup();
    github.getTree.mockResolvedValue({
      sha: "abc",
      truncated: false,
      tree: [
        { path: "app/page.tsx", mode: "100644", type: "blob", sha: "1", size: 30 },
        { path: "data/2026.csv", mode: "100644", type: "blob", sha: "2", size: 1500 * 1024 * 1024 },
      ],
    });
    const read = vi.fn().mockResolvedValue("export default function P() {}");
    const result = await getPublicMap(link, { github: github as never, cache, allowNewAnalysis: () => true, rawReader: () => read });
    expect(result).toMatchObject({ ok: true });
    expect(github.downloadTarball).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledWith("app/page.tsx");
  });

  it("refuses when the code itself is too big, before downloading", async () => {
    const { github, cache } = setup();
    github.getTree.mockResolvedValue({
      sha: "abc",
      truncated: false,
      tree: Array.from({ length: 450 }, (_, i) => ({ path: `src/m${i}.ts`, mode: "100644", type: "blob", sha: `s${i}`, size: 200 * 1024 })).concat([
        { path: "data/big.bin", mode: "100644", type: "blob", sha: "b", size: 400 * 1024 * 1024 },
      ]),
    });
    const result = await getPublicMap(link, { github: github as never, cache, allowNewAnalysis: () => true, rawReader: () => vi.fn() });
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("code alone is too big") });
    expect(github.downloadTarball).not.toHaveBeenCalled();
  });

  it("maps repositories with a large git history but small current files", async () => {
    const { github, cache } = setup({ size: 428 * 1024 });
    const result = await getPublicMap(link, { github: github as never, cache, allowNewAnalysis: () => true });
    expect(result).toMatchObject({ ok: true });
  });

  it("serves an unchanged commit from the cache, even over the allowance", async () => {
    const { github, cache } = setup();
    await getPublicMap(link, { github: github as never, cache, allowNewAnalysis: () => true });
    const architecture = vi.mocked(cache.put).mock.calls[0]![3];
    vi.mocked(cache.get).mockResolvedValue({ commitSha: "abc", architecture, summary: "s" });
    github.getTree.mockClear();
    const result = await getPublicMap(link, { github: github as never, cache, allowNewAnalysis: () => false });
    expect(result).toMatchObject({ ok: true, summary: "s" });
    expect(github.getTree).not.toHaveBeenCalled();
  });

  it("analyzes again when the commit changed", async () => {
    const { github, cache } = setup();
    vi.mocked(cache.get).mockResolvedValue({ commitSha: "old", architecture: {}, summary: "s" });
    await getPublicMap(link, { github: github as never, cache, allowNewAnalysis: () => true });
    expect(github.getTree).toHaveBeenCalled();
  });

  it("gives guests a detailed map when AI is on, and upgrades older cached maps", async () => {
    const { github, cache } = setup();
    github.getTree.mockResolvedValue({
      sha: "abc",
      truncated: false,
      tree: [
        { path: "README.md", mode: "100644", type: "blob", sha: "r", size: 10 },
        { path: "app/page.tsx", mode: "100644", type: "blob", sha: "1", size: 30 },
        { path: "lib/db.ts", mode: "100644", type: "blob", sha: "2", size: 30 },
      ],
    });
    const plan = {
      summary: "Detailed.",
      groups: [],
      nodes: [
        { id: "p", label: "Home Page", type: "page", layer: "frontend", group: "", path: "app/page.tsx", description: "d" },
        { id: "d", label: "Database Client", type: "database", layer: "data", group: "", path: "lib", description: "d" },
      ],
      edges: [{ source: "p", target: "d", relationship: "queries", label: "reads", evidencePath: "app/page.tsx", inferred: false }],
    };
    const ai = { generate: vi.fn().mockResolvedValue({ text: JSON.stringify(plan), model: "m", usage: { inputTokens: 1, outputTokens: 1 }, finishReason: "complete" }) };
    const staticMap = { version: 1, generatedAt: "x", commitSha: "abc", snapshotId: null, source: "static", nodes: [{ id: "a", name: "A", type: "page", layer: "frontend", files: [], fileCount: 1, concepts: [] }], edges: [], layers: [] };
    vi.mocked(cache.get).mockResolvedValue({ commitSha: "abc", architecture: staticMap, summary: "old" });
    const result = await getPublicMap(link, { github: github as never, cache, allowNewAnalysis: () => true, ai: ai as never });
    expect(result).toMatchObject({ ok: true, summary: "Detailed." });
    expect(result.ok && result.architecture.source).toBe("ai");
    expect(ai.generate.mock.calls[0]![0].messages[0].content).toContain("<readme");
  });

  it("stops new work over the allowance", async () => {
    const { github, cache } = setup();
    const result = await getPublicMap(link, { github: github as never, cache, allowNewAnalysis: () => false });
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("sign in") });
    expect(github.getTree).not.toHaveBeenCalled();
  });

  it("explains GitHub's errors", async () => {
    const { github, cache } = setup();
    github.getRepo.mockRejectedValue(new GitHubError("x", "not_found", 404));
    expect(await getPublicMap(link, { github: github as never, cache, allowNewAnalysis: () => true })).toMatchObject({ ok: false, error: expect.stringContaining("public") });
    github.getRepo.mockRejectedValue(new GitHubError("x", "rate_limited", 429));
    expect(await getPublicMap(link, { github: github as never, cache, allowNewAnalysis: () => true })).toMatchObject({ ok: false, error: expect.stringContaining("limit") });
  });
});

describe("createRateLimiter", () => {
  it("blocks past the limit and recovers", async () => {
    const { createRateLimiter } = await import("./rate-limit");
    let time = 0;
    const allow = createRateLimiter(2, 100, () => time);
    expect([allow("a"), allow("a"), allow("a"), allow("b")]).toEqual([true, true, false, true]);
    time = 101;
    expect(allow("a")).toBe(true);
  });
});
