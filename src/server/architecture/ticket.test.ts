import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { signTicket, verifyTicket } from "./ticket";

const base = { kind: "guest" as const, repo: "a/b", branch: "main", projectId: null, snapshotId: null, commitSha: "abc", readmePath: null, paths: ["x.ts"], summary: "" };

beforeEach(() => vi.stubEnv("GITHUB_TOKEN_ENCRYPTION_KEY", "test-secret"));
afterEach(() => vi.unstubAllEnvs());

describe("detail tickets", () => {
  it("round-trips and expires", () => {
    const token = signTicket(base, 1_000);
    expect(verifyTicket(token, 2_000)).toMatchObject({ repo: "a/b", paths: ["x.ts"] });
    expect(verifyTicket(token, 1_000 + 16 * 60 * 1000)).toBeNull();
  });

  it("rejects changed or foreign tickets", () => {
    const token = signTicket(base);
    const [payload, signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...base, paths: ["evil.ts"], expires: Date.now() + 60_000 })).toString("base64url");
    expect(verifyTicket(`${forged}.${signature}`)).toBeNull();
    vi.stubEnv("GITHUB_TOKEN_ENCRYPTION_KEY", "other-secret");
    expect(verifyTicket(`${payload}.${signature}`)).toBeNull();
    expect(verifyTicket("garbage")).toBeNull();
    expect(verifyTicket(42)).toBeNull();
  });
});
