import { describe, expect, it } from "vitest";

import { swapTarget } from "./swap-link";

describe("swapTarget", () => {
  it("opens a repository's map", () => {
    expect(swapTarget("pallets", "flask")).toBe("/explore/pallets/flask");
  });
  it("keeps the branch from a /tree/ link", () => {
    expect(swapTarget("pallets", "flask", ["tree", "stable"])).toBe("/explore/pallets/flask?branch=stable");
    expect(swapTarget("org", "app", ["tree", "feature", "login"])).toBe("/explore/org/app?branch=feature%2Flogin");
  });
  it("ignores other GitHub pages under a repository", () => {
    expect(swapTarget("pallets", "flask", ["issues"])).toBe("/explore/pallets/flask");
  });
  it("leaves ArchGit's own pages alone", () => {
    expect(swapTarget("projects", "new")).toBeNull();
    expect(swapTarget("API", "github")).toBeNull();
  });
  it("rejects names that can't be repositories", () => {
    expect(swapTarget("..", "flask")).toBeNull();
    expect(swapTarget("pallets", "fl ask")).toBeNull();
  });
});
