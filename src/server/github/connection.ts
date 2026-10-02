import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret, encryptSecret } from "@/server/crypto";
import { GitHubClient, GitHubError } from "./client";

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
}) {
  const admin = createAdminClient();
  const { error } = await admin.from("github_connections").upsert({
    user_id: input.userId,
    github_user_id: input.githubUserId,
    login: input.login,
    avatar_url: input.avatarUrl,
    scopes: input.scopes,
    access_token_encrypted: encryptSecret(input.accessToken),
  });
  if (error) throw error;
}

/** Returns the decrypted token, or null when the user hasn't connected GitHub. Server use only. */
export async function getAccessToken(userId: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("github_connections")
    .select("access_token_encrypted")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data ? decryptSecret(data.access_token_encrypted) : null;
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

/** A GitHub client acting as this user. */
export async function githubClientFor(userId: string): Promise<GitHubClient> {
  const token = await getAccessToken(userId);
  if (!token) throw new GitHubNotConnectedError();
  return new GitHubClient(token);
}
