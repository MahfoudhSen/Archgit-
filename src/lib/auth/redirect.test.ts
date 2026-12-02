import { describe, expect, it } from "vitest";

import { safeNextPath } from "./redirect";

describe("safeNextPath", () => {
  it("keeps paths on this site", () => {
    expect(safeNextPath("/projects/1?tab=map#x")).toBe("/projects/1?tab=map#x");
    expect(safeNextPath("/")).toBe("/");
  });

  it("refuses anything that would leave the site", () => {
    for (const bad of ["//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "/\r/evil.com", "https://evil.com", "evil.com", "/%09/evil.com/../", ""]) {
      const result = safeNextPath(bad);
      expect(new URL(`${result}?x`, "https://archgit.com").host, JSON.stringify(bad)).toBe("archgit.com");
    }
    expect(safeNextPath("/\t/evil.com")).toBe("/dashboard");
    expect(safeNextPath(42)).toBe("/dashboard");
  });
});
