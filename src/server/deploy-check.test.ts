import { describe, expect, it } from "vitest";

import { deploymentProblems } from "./deploy-check";

const good = {
  NEXT_PUBLIC_SITE_URL: "https://archgit.com",
  NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "a",
  SUPABASE_SERVICE_ROLE_KEY: "b",
  GITHUB_CLIENT_ID: "c",
  GITHUB_CLIENT_SECRET: "d",
  GITHUB_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"),
};

describe("deploymentProblems", () => {
  it("accepts a complete production setup", () => {
    expect(deploymentProblems(good)).toEqual([]);
  });
  it("names each missing setting", () => {
    expect(deploymentProblems({ ...good, GITHUB_CLIENT_SECRET: "", SUPABASE_SERVICE_ROLE_KEY: undefined })).toEqual([
      "SUPABASE_SERVICE_ROLE_KEY is not set.",
      "GITHUB_CLIENT_SECRET is not set.",
    ]);
  });
  it("catches a site URL left on localhost, without https, or with a trailing slash", () => {
    expect(deploymentProblems({ ...good, NEXT_PUBLIC_SITE_URL: "http://localhost:3000" })).toContain("NEXT_PUBLIC_SITE_URL still points to localhost.");
    expect(deploymentProblems({ ...good, NEXT_PUBLIC_SITE_URL: "http://archgit.com" })).toContain("NEXT_PUBLIC_SITE_URL should start with https://.");
    expect(deploymentProblems({ ...good, NEXT_PUBLIC_SITE_URL: "https://archgit.com/" })).toContain("NEXT_PUBLIC_SITE_URL should not end with a slash.");
  });
  it("catches a malformed encryption key", () => {
    expect(deploymentProblems({ ...good, GITHUB_TOKEN_ENCRYPTION_KEY: "short" })[0]).toContain("32 random bytes");
  });
});
