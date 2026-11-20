import { describe, expect, it } from "vitest";

import { eraAt, historyPaths, mapTimeline, walkthroughOrder, walkthroughTimeline } from "@/lib/architecture/history";
import type { Architecture } from "@/lib/architecture/types";
import { lastPage } from "@/server/github/client";
import type { GitHubClient } from "@/server/github/client";
import { readMapHistory, samplePages } from "./history";

describe("samplePages", () => {
  it("spreads points from the first commit to the newest", () => {
    expect(samplePages(100, 5)).toEqual([100, 75, 51, 26, 1]);
  });
  it("uses every commit of a short history", () => {
    expect(samplePages(3, 12)).toEqual([3, 2, 1]);
    expect(samplePages(1, 12)).toEqual([1]);
    expect(samplePages(0, 12)).toEqual([]);
  });
});

describe("lastPage", () => {
  it("reads the last page from GitHub's Link header", () => {
    const link =
      '<https://api.github.com/repositories/1/commits?sha=x&per_page=1&page=2>; rel="next", <https://api.github.com/repositories/1/commits?sha=x&per_page=1&page=345>; rel="last"';
    expect(lastPage(link)).toBe(345);
    expect(lastPage(null)).toBeNull();
  });
});

/** Four commits: the app starts with a page, then gains an API, then a database helper. */
function fakeGitHub(): GitHubClient {
  const history = [
    { sha: "d4", tree: ["web/page.tsx", "api/route.ts", "lib/db.ts", "README.md"], message: "Add the database\n\nlong body" },
    { sha: "c3", tree: ["web/page.tsx", "api/route.ts", "README.md"], message: "Add the API" },
    { sha: "b2", tree: ["web/page.tsx", "README.md"], message: "First page" },
    { sha: "a1", tree: ["README.md"], message: "Initial commit" },
  ];
  return {
    commitPage: async (_repo: string, _sha: string, page: number) => {
      const c = history[page - 1]!;
      return {
        pages: history.length,
        commits: [{ sha: c.sha, commit: { message: c.message, committer: { date: `2026-0${5 - page}-01T00:00:00Z` }, author: null, tree: { sha: `t-${c.sha}` } } }],
      };
    },
    getTree: async (_repo: string, treeSha: string) => {
      const c = history.find((h) => `t-${h.sha}` === treeSha)!;
      return { sha: treeSha, truncated: false, tree: c.tree.map((path) => ({ path, type: "blob", mode: "100644", sha: path })) };
    },
  } as unknown as GitHubClient;
}

const architecture = {
  version: 1,
  nodes: [
    { id: "web", name: "Web", type: "page", layer: "frontend", description: "", files: ["web/page.tsx"], fileCount: 1, concepts: [] },
    { id: "api", name: "API", type: "api", layer: "api", description: "", files: ["api/route.ts"], fileCount: 1, concepts: [] },
    { id: "db", name: "Database", type: "utility", layer: "data", description: "", files: ["lib/db.ts"], fileCount: 1, concepts: [] },
    { id: "stripe", name: "Stripe", type: "external", layer: "external", description: "", files: [], fileCount: 0, concepts: [] },
  ],
  edges: [
    { id: "web-api", source: "web", target: "api", relationship: "calls", weight: 1, evidence: "web/page.tsx" },
    { id: "api-db", source: "api", target: "db", relationship: "imports", weight: 1 },
    { id: "api-stripe", source: "api", target: "stripe", relationship: "calls", weight: 1 },
  ],
} as unknown as Architecture;

describe("readMapHistory", () => {
  it("reports which files existed at each point, oldest first", async () => {
    const history = await readMapHistory({ github: fakeGitHub(), fullName: "o/r", sha: "d4", paths: historyPaths(architecture) });
    expect(history.totalCommits).toBe(4);
    expect(history.points.map((p) => p.message)).toEqual(["Initial commit", "First page", "Add the API", "Add the database"]);
    expect(history.points.map((p) => p.fileCount)).toEqual([1, 2, 3, 4]);
    expect(history.files).toEqual({ "web/page.tsx": "0111", "api/route.ts": "0011", "lib/db.ts": "0001" });
  });
});

describe("mapTimeline", () => {
  it("shows parts and connections appearing as the code is added", async () => {
    const history = await readMapHistory({ github: fakeGitHub(), fullName: "o/r", sha: "d4", paths: historyPaths(architecture) });
    const timeline = mapTimeline(architecture, history.files, history.points.length);
    expect(timeline.nodes.get("web")).toEqual([false, true, true, true]);
    expect(timeline.nodes.get("db")).toEqual([false, false, false, true]);
    // An outside service appears with the part that talks to it.
    expect(timeline.nodes.get("stripe")).toEqual([false, false, true, true]);
    expect(timeline.edges.get("web-api")).toEqual([false, false, true, true]);
    expect(timeline.edges.get("api-db")).toEqual([false, false, false, true]);
    expect(eraAt(timeline.nodes.get("api"), 1)).toBe("absent");
    expect(eraAt(timeline.nodes.get("api"), 2)).toBe("new");
    expect(eraAt(timeline.nodes.get("api"), 3)).toBe("present");
  });
});

describe("walkthrough", () => {
  it("starts where users come in and adds one connected part per step", () => {
    expect(walkthroughOrder(architecture)).toEqual(["web", "api", "db", "stripe"]);
  });
  it("adds each part's connections when both ends are shown", () => {
    const timeline = walkthroughTimeline(architecture);
    expect(timeline.nodes.get("web")).toEqual([true, true, true, true]);
    expect(timeline.nodes.get("stripe")).toEqual([false, false, false, true]);
    expect(timeline.edges.get("web-api")).toEqual([false, true, true, true]);
    expect(eraAt(timeline.nodes.get("web"), 0, true)).toBe("new");
    expect(eraAt(timeline.edges.get("api-db"), 2, true)).toBe("new");
  });
  it("covers parts that nothing connects to", () => {
    const loose = { ...architecture, nodes: [...architecture.nodes, { ...architecture.nodes[0]!, id: "docs", name: "Docs", layer: "external" }] };
    expect(walkthroughOrder(loose as Architecture)).toHaveLength(5);
  });
});

describe("mainPath", () => {
  it("names a part's only file or shared folder", async () => {
    const { mainPath } = await import("@/lib/architecture/history");
    expect(mainPath(["app/orders/page.tsx"])).toBe("app/orders/page.tsx");
    expect(mainPath(["app/api/orders/route.ts", "app/api/orders/[id]/route.ts"])).toBe("app/api/orders/");
    expect(mainPath(["web/a.ts", "lib/b.ts"])).toBe("(several folders)");
    expect(mainPath([])).toBeNull();
    expect(mainPath(["packages/server/src/handlers/payments/refunds.ts"])).toBe("…/handlers/payments/refunds.ts");
  });
});

describe("sideAndKind", () => {
  it("doesn't repeat a word", async () => {
    const { sideAndKind } = await import("@/lib/architecture/history");
    expect(sideAndKind("API", "API")).toEqual({ side: "API", kind: null });
    expect(sideAndKind("External services", "External")).toEqual({ side: "External services", kind: null });
    expect(sideAndKind("Frontend", "Page")).toEqual({ side: "Frontend", kind: "Page" });
  });
});
