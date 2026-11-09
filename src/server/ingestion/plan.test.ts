import { describe, expect, it } from "vitest";

import type { GitHubTreeEntry } from "@/server/github/client";
import { planIngestion, supportRank } from "./plan";

const blob = (path: string, size = 100): GitHubTreeEntry => ({ path, mode: "100644", type: "blob", sha: `sha-${path}`, size });

describe("planIngestion", () => {
  const tree: GitHubTreeEntry[] = [
    { path: "src", mode: "040000", type: "tree", sha: "t" },
    blob("src/index.ts"),
    blob("src/deep/nested/util.ts"),
    blob(".env"),
    blob("config/.env.local"),
    blob("node_modules/react/index.js"),
    blob("public/logo.png"),
    blob("data/huge.json", 5 * 1024 * 1024),
    blob("package.json"),
    { path: "link", mode: "120000", type: "blob", sha: "l", size: 10 },
  ];

  it("keeps source and big data files, drops secrets, ignored and symlinks", () => {
    const plan = planIngestion(tree, { ignorePatterns: [], limits: { maxFilesAnalyzed: 100, maxFileSizeKb: 256 } });
    expect(plan.files.map((f) => f.path)).toEqual(["data/huge.json", "package.json", "src/deep/nested/util.ts", "src/index.ts"]);
    expect(plan.skipped).toEqual({ ignored: 2, secret: 2, tooLarge: 0, overLimit: 0 });
    expect(plan.totalBytes).toBe(300 + 5 * 1024 * 1024);
    expect(plan.files.find((f) => f.path === "src/index.ts")!.language).toBe("TypeScript");
  });

  it("applies the file cap keeping shallow paths first", () => {
    const plan = planIngestion(tree, { ignorePatterns: [], limits: { maxFilesAnalyzed: 2, maxFileSizeKb: 256 } });
    expect(plan.files.map((f) => f.path)).toEqual(["package.json", "src/index.ts"]);
    expect(plan.skipped.overLimit).toBe(2);
  });

  it("honours project ignore rules", () => {
    const plan = planIngestion(tree, { ignorePatterns: ["deep/"], limits: { maxFilesAnalyzed: 100, maxFileSizeKb: 256 } });
    expect(plan.files.map((f) => f.path)).not.toContain("src/deep/nested/util.ts");
  });
  it("reads app code before tests, docs and examples when over the limit", () => {
    const tree = ["tests/a_test.py", "docs/guide.md", "examples/app.py", "src/pkg/core.py", "src/pkg/deep/x.py"].map(
      (path) => ({ path, mode: "100644", type: "blob", sha: path, size: 10 }) as GitHubTreeEntry,
    );
    const plan = planIngestion(tree, { ignorePatterns: [], limits: { maxFilesAnalyzed: 2, maxFileSizeKb: 256 } });
    expect(plan.files.map((f) => f.path)).toEqual(["src/pkg/core.py", "src/pkg/deep/x.py"]);
    expect(supportRank("src/app.test.ts")).toBe(1);
    expect(supportRank("src/latest.ts")).toBe(0);
  });

  it("reads code before thousands of data files", () => {
    const tree = [
      ...Array.from({ length: 30 }, (_, i) => ({ path: `Data/ranking-${i}.csv`, mode: "100644", type: "blob", sha: `d${i}`, size: 10 }) as GitHubTreeEntry),
      { path: "source/process.py", mode: "100644", type: "blob", sha: "p", size: 10 } as GitHubTreeEntry,
      { path: "README.md", mode: "100644", type: "blob", sha: "r", size: 10 } as GitHubTreeEntry,
    ];
    const plan = planIngestion(tree, { ignorePatterns: [], limits: { maxFilesAnalyzed: 3, maxFileSizeKb: 256 } });
    expect(plan.files.map((f) => f.path)).toContain("source/process.py");
  });
  it("keeps big data files on the list, since they're never read", () => {
    const tree = [
      { path: "Data/ranking-2026-11-08.csv", mode: "100644", type: "blob", sha: "d", size: 900 * 1024 } as GitHubTreeEntry,
      { path: "src/huge.ts", mode: "100644", type: "blob", sha: "h", size: 900 * 1024 } as GitHubTreeEntry,
    ];
    const plan = planIngestion(tree, { ignorePatterns: [], limits: { maxFilesAnalyzed: 500, maxFileSizeKb: 256 } });
    expect(plan.files.map((f) => f.path)).toEqual(["Data/ranking-2026-11-08.csv"]);
    expect(plan.skipped.tooLarge).toBe(1);
  });
});
