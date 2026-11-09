"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { parseRepoLink } from "@/lib/github-link";
import type { ClaudeChoice } from "@/server/ai/claude";
import { BAD_KEY_MESSAGE, modelForOwnKey } from "@/server/ai/own-key";
import { allowGuestAnalysis, clientIp } from "@/server/explore/guest-limit";
import { databaseMapCache, getPublicMap, guestGitHubClient } from "@/server/explore/public-map";

export async function openCodebase(_prev: { error?: string }, formData: FormData): Promise<{ error?: string }> {
  const link = parseRepoLink(String(formData.get("link") ?? "").slice(0, 500));
  if (!link) return { error: "Paste a GitHub link, like https://github.com/owner/repository." };
  const branch = link.branch ? `?branch=${encodeURIComponent(link.branch)}` : "";
  redirect(`/explore/${link.fullName}${branch}`);
}

/**
 * Makes a detailed map of a public repository with the visitor's own Claude
 * or OpenAI key. The key is used for this request only: it is not stored or logged, and
 * the AI provider bills the visitor's account. The finished map is saved like any guest
 * map, so the page shows it on refresh.
 */
export async function detailGuestMap(input: {
  repo: string;
  branch: string | null;
  aiKey: string;
  claudeChoice?: ClaudeChoice;
}): Promise<{ ok: boolean; error?: string }> {
  const model = modelForOwnKey(String(input.aiKey ?? ""), input.claudeChoice === "accurate" ? "accurate" : "fast");
  if (!model) return { ok: false, error: BAD_KEY_MESSAGE };
  const link = parseRepoLink(String(input.repo ?? "").slice(0, 200));
  if (!link) return { ok: false, error: "That isn't a GitHub repository link." };
  const branch = typeof input.branch === "string" && input.branch.length <= 200 ? input.branch : null;

  const visitor = clientIp(await headers());
  const map = await getPublicMap(
    { fullName: link.fullName, branch },
    {
      github: guestGitHubClient(),
      cache: databaseMapCache,
      allowNewAnalysis: () => allowGuestAnalysis(visitor),
      ai: model,
      aiRequired: true,
    },
  );
  return map.ok ? { ok: true } : { ok: false, error: map.error };
}
