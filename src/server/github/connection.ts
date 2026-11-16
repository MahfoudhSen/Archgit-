import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret, encryptSecret } from "@/server/crypto";
import { GitHubClient, GitHubError } from "./client";
import { renewGitHubToken, type RenewedToken } from "./oauth";

/**
 * What's kept, encrypted, for each connection: the access token, and when the
 * sign-in app hands them out, a refresh token and expiry so ArchGit can renew
 * access on its own instead of asking the person to reconnect. Older rows
 * hold just the access token.
 */
export type StoredToken = { access: string; refresh?: string; expiresAt?: number };

export function packToken(token: StoredToken): string {
  return token.refresh || token.expiresAt ? JSON.stringify({ v: 2, ...token }) : token.access;
}

export function unpackToken(plain: string): StoredToken {
  if (plain.startsWith("{")) {
    try {
      const parsed = JSON.parse(plain) as Partial<StoredToken> & { v?: number };
      if (parsed.v === 2 && typeof parsed.access === "string") {
        return {
          access: parsed.access,
          refresh: typeof parsed.refresh === "string" ? parsed.refresh : undefined,
          expiresAt: typeof parsed.expiresAt === "number" ? parsed.expiresAt : undefined,
        };
      }
    } catch {
      // Not a stored bundle: fall through to a plain token.
    }
  }
  return { access: plain };
}

/** GitHub's expiring tokens last 8 hours; used when sign-in doesn't say. */
const DEFAULT_LIFETIME_S = 8 * 60 * 60;
const RENEW_EARLY_MS = 5 * 60 * 1000;

function fromRenewal(renewed: RenewedToken, previous: StoredToken, now = Date.now()): StoredToken {
  return {
    access: renewed.accessToken,
    refresh: renewed.refreshToken ?? previous.refresh,
    expiresAt: now + (renewed.expiresInSeconds ?? DEFAULT_LIFETIME_S) * 1000,
  };
}

export type GitHubConnectionInfo = {
  login: string;
  avatarUrl: string | null;
  connectedAt: string;
};

/** Public details of the user's connection, read through RLS (no token). */
export async function getConnectionInfo(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  userId: string,
): Promise<GitHubConnectionInfo | null> {
  const { data, error } = await supabase
    .from("github_connections")
    .select("login, avatar_url, created_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data ? { login: data.login, avatarUrl: data.avatar_url, connectedAt: data.created_at } : null;
}

export async function saveConnection(input: {
  userId: string;
  githubUserId: number;
  login: string;
  avatarUrl: string | null;
  scopes: string[];
  accessToken: string;
  /** Present when the sign-in app gives out expiring tokens. */
  refreshToken?: string | null;
  expiresInSeconds?: number | null;
}) {
  const stored: StoredToken = { access: input.accessToken };
  if (input.refreshToken) {
    stored.refresh = input.refreshToken;
    stored.expiresAt = Date.now() + (input.expiresInSeconds ?? DEFAULT_LIFETIME_S) * 1000;
  }
  const admin = createAdminClient();
  const { error } = await admin.from("github_connections").upsert({
    user_id: input.userId,
    github_user_id: input.githubUserId,
    login: input.login,
    avatar_url: input.avatarUrl,
    scopes: input.scopes,
    access_token_encrypted: encryptSecret(packToken(stored)),
  });
  if (error) throw error;
}

async function readStoredToken(userId: string): Promise<StoredToken | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("github_connections")
    .select("access_token_encrypted")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data ? unpackToken(decryptSecret(data.access_token_encrypted)) : null;
}

/** Returns the decrypted access token, or null when the user hasn't connected GitHub. Server use only. */
export async function getAccessToken(userId: string): Promise<string | null> {
  return (await readStoredToken(userId))?.access ?? null;
}

/** Swaps an expired token for a fresh one and saves it. Null when that isn't possible. */
async function renewStoredToken(userId: string, current: StoredToken): Promise<StoredToken | null> {
  if (!current.refresh) return null;
  const renewed = await renewGitHubToken(current.refresh);
  if (!renewed) return null;
  const next = fromRenewal(renewed, current);
  const { error } = await createAdminClient()
    .from("github_connections")
    .update({ access_token_encrypted: encryptSecret(packToken(next)) })
    .eq("user_id", userId);
  if (error) console.error("Saving a renewed GitHub token failed", error);
  return next;
}

export async function deleteConnection(userId: string): Promise<string | null> {
  const token = await getAccessToken(userId).catch(() => null);
  const admin = createAdminClient();
  const { error } = await admin.from("github_connections").delete().eq("user_id", userId);
  if (error) throw error;
  return token;
}

export class GitHubNotConnectedError extends GitHubError {
  constructor() {
    super("Connect GitHub first.", "unauthorized");
    this.name = "GitHubNotConnectedError";
  }
}

/**
 * A GitHub client acting as this user. An expiring token is renewed shortly
 * before it runs out, and again if GitHub rejects it mid-way.
 */
export async function githubClientFor(userId: string): Promise<GitHubClient> {
  let current = await readStoredToken(userId);
  if (!current) throw new GitHubNotConnectedError();
  if (current.refresh && current.expiresAt && Date.now() > current.expiresAt - RENEW_EARLY_MS) {
    current = (await renewStoredToken(userId, current).catch(() => null)) ?? current;
  }
  let renewed = false;
  return new GitHubClient(current.access, fetch, {
    renewToken: async () => {
      if (renewed || !current) return null;
      renewed = true;
      const next = await renewStoredToken(userId, current);
      if (!next) return null;
      current = next;
      return next.access;
    },
  });
}
