import { describe, expect, it } from "vitest";

import { parseRepoLink } from "./github-link";

describe("parseRepoLink", () => {
  it.each([
    ["https://github.com/vercel/next.js", "vercel/next.js", null],
    ["https://github.com/vercel/next.js/", "vercel/next.js", null],
    ["https://www.github.com/vercel/next.js.git", "vercel/next.js", null],
    ["github.com/vercel/next.js", "vercel/next.js", null],
    ["git@github.com:vercel/next.js.git", "vercel/next.js", null],
    ["  vercel/next.js  ", "vercel/next.js", null],
    ["https://github.com/vercel/next.js/tree/canary", "vercel/next.js", "canary"],
    ["https://github.com/a/b/tree/release/v1", "a/b", "release/v1"],
    ["https://github.com/a/b/blob/main/README.md", "a/b", null],
    ["https://github.com/a/b?tab=readme", "a/b", null],
  ])("%s", (input, fullName, branch) => {
    expect(parseRepoLink(input)).toEqual({ fullName, branch });
  });

  it.each([
    "",
    "hello",
    "https://github.com/vercel",
    "https://gitlab.com/a/b",
    "https://github.com.evil.com/a/b",
    "https://evil.com/github.com/a/b",
    "ftp://github.com/a/b",
    "a/b/c",
    "../..",
    "../repo",
    "owner/..",
    "https://github.com/../repo",
    "a b/c",
  ])("rejects %s", (input) => {
    expect(parseRepoLink(input)).toBeNull();
  });
});
