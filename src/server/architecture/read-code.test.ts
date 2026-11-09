import { describe, expect, it, vi } from "vitest";

import { filesForMap, planRead, readRepoCode } from "./read-code";

const limits = { maxRepoSizeMb: 300, maxFileSizeKb: 256 };
const MB = 1024 * 1024;

describe("reading a repository's code", () => {
  it("downloads small repositories whole", () => {
    expect(planRead({ repoBytes: 10 * MB, needed: [{ path: "a.ts", size: 10 }], limits })).toEqual({ mode: "tarball" });
  });

  it("reads huge repositories with little code file by file", () => {
    expect(planRead({ repoBytes: 1527 * MB, needed: [{ path: "rank.py", size: 4000 }], limits })).toEqual({ mode: "one-by-one" });
  });

  it("refuses when the code itself is too big", () => {
    const needed = Array.from({ length: 401 }, (_, i) => ({ path: `m${i}.ts`, size: 1000 }));
    expect(planRead({ repoBytes: 1000 * MB, needed, limits })).toMatchObject({ mode: "too-big", error: expect.stringContaining("401 files") });
  });

  it("picks code, settings, workflows and the README", () => {
    expect(filesForMap(["README.md", "rank.py", "Data/2026.csv", ".github/workflows/daily.yml", "tsconfig.json", "logo.png"], "README.md")).toEqual([
      "README.md",
      "rank.py",
      ".github/workflows/daily.yml",
      "tsconfig.json",
    ]);
  });

  it("fetches files one by one, trimming large ones and skipping failures", async () => {
    const readFile = vi.fn(async (path: string) => {
      if (path === "gone.py") throw new Error("404");
      return path === "big.py" ? "x".repeat(300 * 1024) : "print(1)";
    });
    const downloadTarball = vi.fn();
    const contents = await readRepoCode({ plan: { mode: "one-by-one" }, needed: ["a.py", "big.py", "gone.py"], limits, downloadTarball, readFile });
    expect(downloadTarball).not.toHaveBeenCalled();
    expect([...contents.keys()].sort()).toEqual(["a.py", "big.py"]);
    expect(contents.get("big.py")).toHaveLength(256 * 1024);
  });
});
