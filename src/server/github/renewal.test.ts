import { afterEach, describe, expect, it, vi } from "vitest";

import { GitHubClient, GitHubError } from "./client";
import { packToken, unpackToken } from "./connection";
import { renewGitHubToken } from "./oauth";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("stored GitHub tokens", () => {
  it("keeps old rows (a bare token) readable", () => {
    expect(unpackToken("gho_abc")).toEqual({ access: "gho_abc" });
  });
  it("stores a bare token when there is nothing to renew with", () => {
    expect(packToken({ access: "gho_abc" })).toBe("gho_abc");
  });
  it("round-trips a token with its refresh token and expiry", () => {
    const stored = { access: "ghu_a", refresh: "ghr_b", expiresAt: 1_800_000_000_000 };
    expect(unpackToken(packToken(stored))).toEqual(stored);
  });
});

describe("GitHubClient renewal", () => {
  it("renews once and retries when GitHub rejects an expired token", async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const auth = new Headers(init?.headers).get("authorization") ?? "";
      seen.push(auth);
      return auth === "Bearer fresh" ? json({ id: 1, login: "octo", avatar_url: null, name: null }) : json({}, 401);
    }) as unknown as typeof fetch;
    const renewToken = vi.fn(async () => "fresh");
    const viewer = await new GitHubClient("expired", fetchImpl, { renewToken }).viewer();
    expect(viewer.login).toBe("octo");
    expect(seen).toEqual(["Bearer expired", "Bearer fresh"]);
    expect(renewToken).toHaveBeenCalledTimes(1);
  });

  it("asks the person to reconnect when renewal isn't possible", async () => {
    const fetchImpl = vi.fn(async () => json({}, 401)) as unknown as typeof fetch;
    const client = new GitHubClient("expired", fetchImpl, { renewToken: async () => null });
    await expect(client.viewer()).rejects.toMatchObject({ kind: "unauthorized", message: expect.stringMatching(/Reconnect GitHub/) });
    await expect(client.viewer()).rejects.toBeInstanceOf(GitHubError);
  });
});

describe("renewGitHubToken", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("trades a refresh token for a new access token", async () => {
    vi.stubEnv("GITHUB_CLIENT_ID", "id");
    vi.stubEnv("GITHUB_CLIENT_SECRET", "secret");
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      expect(JSON.parse(String(init?.body))).toMatchObject({ grant_type: "refresh_token", refresh_token: "ghr_old", client_id: "id" });
      return json({ access_token: "ghu_new", refresh_token: "ghr_new", expires_in: 28800 });
    }) as unknown as typeof fetch;
    await expect(renewGitHubToken("ghr_old", fetchImpl)).resolves.toEqual({
      accessToken: "ghu_new",
      refreshToken: "ghr_new",
      expiresInSeconds: 28800,
    });
  });

  it("gives up without the app's client settings or when GitHub refuses", async () => {
    vi.stubEnv("GITHUB_CLIENT_ID", "");
    const never = vi.fn() as unknown as typeof fetch;
    await expect(renewGitHubToken("ghr_old", never)).resolves.toBeNull();
    vi.stubEnv("GITHUB_CLIENT_ID", "id");
    vi.stubEnv("GITHUB_CLIENT_SECRET", "secret");
    await expect(renewGitHubToken("ghr_old", (async () => json({ error: "bad_refresh_token" })) as unknown as typeof fetch)).resolves.toBeNull();
  });
});
