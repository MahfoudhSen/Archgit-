"use server";

import { redirect } from "next/navigation";

import { parseRepoLink } from "@/lib/github-link";

export async function openCodebase(_prev: { error?: string }, formData: FormData): Promise<{ error?: string }> {
  const link = parseRepoLink(String(formData.get("link") ?? "").slice(0, 500));
  if (!link) return { error: "Paste a GitHub link, like https://github.com/owner/repository." };
  const branch = link.branch ? `?branch=${encodeURIComponent(link.branch)}` : "";
  redirect(`/explore/${link.fullName}${branch}`);
}

