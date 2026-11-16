import "server-only";

import { requireServerEnv } from "@/server/env";

/**
 * GitHub OAuth app flow (spec 17). Users authorise ArchGit on github.com;
 * we never see their password.
 *
 * `repo` is needed to read private repositories and, later, to push changes
 * the user has reviewed and approved. `read:user` identifies the account.
 */
/** Short-lived cookie holding the OAuth state and return path. */
export const GITHUB_STATE_COOKIE = "vp_github_oauth";

export const GITHUB_SCOPES = ["read:user", "repo"];

export function authorizeUrl({ state, redirectUri }: { state: string; redirectUri: string }): string {
  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", requireServerEnv("GITHUB_CLIENT_ID"));
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("scope", GITHUB_SCOPES.join(" "));
  url.searchParams.set("state", state);
  url.searchParams.set("allow_signup", "true");
  return url.toString();
}

export async function exchangeCode({ code, redirectUri }: { code: string; redirectUri: string }) {
  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: requireServerEnv("GITHUB_CLIENT_ID"),
      client_secret: requireServerEnv("GITHUB_CLIENT_SECRET"),
      code,
      redirect_uri: redirectUri,
    }),
    cache: "no-store",
  });
  const body = (await response.json().catch(() => ({}))) as TokenResponse;
  if (!response.ok || !body.access_token) {
    throw new Error(`GitHub token exchange failed: ${body.error ?? response.status}`);
  }
  return {
    accessToken: body.access_token,
    scopes: (body.scope ?? "").split(/[ ,]+/).filter(Boolean),
    refreshToken: body.refresh_token ?? null,
    expiresInSeconds: body.expires_in ?? null,
  };
}

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
};

export type RenewedToken = { accessToken: string; refreshToken: string | null; expiresInSeconds: number | null };

/**
 * Trades a refresh token for a new access token. GitHub gives these out when
 * the sign-in app has expiring tokens (GitHub Apps do, by default, every 8
 * hours). Null when renewal isn't possible, so the person reconnects instead.
 */
export async function renewGitHubToken(refreshToken: string, fetchImpl: typeof fetch = fetch): Promise<RenewedToken | null> {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const secret = process.env.GITHUB_CLIENT_SECRET;
  if (!clientId || !secret) return null;
  const base = (process.env.GITHUB_OAUTH_URL || "https://github.com").replace(/\/$/, "");
  const response = await fetchImpl(`${base}/login/oauth/access_token`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: clientId, client_secret: secret, grant_type: "refresh_token", refresh_token: refreshToken }),
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!response?.ok) return null;
  const body = (await response.json().catch(() => ({}))) as TokenResponse;
  if (!body.access_token) return null;
  return { accessToken: body.access_token, refreshToken: body.refresh_token ?? null, expiresInSeconds: body.expires_in ?? null };
}

/** Best-effort: revoke the user's grant so disconnecting really removes access. */
export async function revokeGrant(accessToken: string): Promise<void> {
  const clientId = requireServerEnv("GITHUB_CLIENT_ID");
  const secret = requireServerEnv("GITHUB_CLIENT_SECRET");
  await fetch(`https://api.github.com/applications/${clientId}/grant`, {
    method: "DELETE",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Basic ${Buffer.from(`${clientId}:${secret}`).toString("base64")}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "ArchGit",
    },
    body: JSON.stringify({ access_token: accessToken }),
  }).catch(() => undefined);
}

export function isGitHubConfigured(): boolean {
  return Boolean(
    process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET && process.env.GITHUB_TOKEN_ENCRYPTION_KEY,
  );
}
