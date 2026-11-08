"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { parseRepoLink } from "@/lib/github-link";
import { OPENAI_KEY_PATTERN, OpenAIMapModel } from "@/server/ai/openai";
import { serverEnv } from "@/server/env";
import { allowGuestAnalysis, clientIp } from "@/server/explore/guest-limit";
import { databaseMapCache, getPublicMap, guestGitHubClient } from "@/server/explore/public-map";

export async function openCodebase(_prev: { error?: string }, formData: FormData): Promise<{ error?: string }> {
  const link = parseRepoLink(String(formData.get("link") ?? "").slice(0, 500));
  if (!link) return { error: "Paste a GitHub link, like https://github.com/owner/repository." };
  const branch = link.branch ? `?branch=${encodeURIComponent(link.branch)}` : "";
  redirect(`/explore/${link.fullName}${branch}`);
}

/**
 * Makes a detailed map of a public repository with the visitor's own OpenAI
 * key. The key is used for this request only: it is not stored or logged, and
 * OpenAI bills the visitor's account. The finished map is saved like any guest
 * map, so the page shows it on refresh.
 */
export async function detailGuestMap(input: { repo: string; branch: string | null; openaiKey: string }): Promise<{ ok: boolean; error?: string }> {
  const key = String(input.openaiKey ?? "").trim();
  if (!OPENAI_KEY_PATTERN.test(key)) return { ok: false, error: "That doesn't look like an OpenAI secret key. It starts with sk-." };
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
      ai: new OpenAIMapModel({ apiKey: key, model: serverEnv().OPENAI_MODEL }),
      aiRequired: true,
    },
  );
  return map.ok ? { ok: true } : { ok: false, error: map.error };
}
