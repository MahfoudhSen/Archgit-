"use server";

import { headers } from "next/headers";
import { z } from "zod";

import { parseRepoLink } from "@/lib/github-link";
import { createClient } from "@/lib/supabase/server";
import { MAX_PATHS, type MapHistory, readMapHistory } from "@/server/architecture/history";
import { currentUserId } from "@/server/auth";
import { logEvent } from "@/server/events";
import { allowGuestAnalysis, clientIp } from "@/server/explore/guest-limit";
import { guestGitHubClient } from "@/server/explore/public-map";
import { GitHubError } from "@/server/github/client";
import { githubClientFor, GitHubNotConnectedError } from "@/server/github/connection";

const inputSchema = z.object({
  target: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("guest"), repo: z.string().max(200), branch: z.string().max(200) }),
    z.object({ kind: z.literal("project"), projectId: z.guid() }),
  ]),
  sha: z.string().regex(/^[0-9a-f]{7,40}$/i),
  paths: z.array(z.string().min(1).max(400)).max(MAX_PATHS),
});

export type HistoryResult = ({ ok: true } & MapHistory) | { ok: false; error: string };

/** The repository's history around a map, for the time slider. */
export async function getMapHistory(input: z.input<typeof inputSchema>): Promise<HistoryResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "This map can't show its history." };
  const { target, sha, paths } = parsed.data;

  try {
    if (target.kind === "guest") {
      const link = parseRepoLink(target.repo);
      if (!link) return { ok: false, error: "That isn't a GitHub repository link." };
      if (!(await allowGuestAnalysis(clientIp(await headers())))) {
        return { ok: false, error: "You've explored a lot recently. Wait a while, or sign in with GitHub to keep going." };
      }
      const github = guestGitHubClient();
      const repo = await github.getRepo(link.fullName);
      if (repo.private) return { ok: false, error: "Guests can only see the history of public repositories." };
      const history = await readMapHistory({ github, fullName: repo.full_name, sha, paths });
      logEvent({ name: "history_viewed", signedIn: Boolean(await currentUserId().catch(() => null)), repo: repo.full_name });
      return { ok: true, ...history };
    }

    const userId = await currentUserId();
    if (!userId) return { ok: false, error: "Sign in again to see this history." };
    // Row Level Security limits this to the signed-in owner's projects.
    const { data: project } = await (await createClient())
      .from("projects")
      .select("github_repo_full_name")
      .eq("id", target.projectId)
      .maybeSingle();
    if (!project?.github_repo_full_name) return { ok: false, error: "Project not found." };
    const history = await readMapHistory({ github: await githubClientFor(userId), fullName: project.github_repo_full_name, sha, paths });
    logEvent({ name: "history_viewed", signedIn: true });
    return { ok: true, ...history };
  } catch (error) {
    if (error instanceof GitHubNotConnectedError) return { ok: false, error: "Connect GitHub first." };
    if (error instanceof GitHubError) {
      return {
        ok: false,
        error: error.kind === "rate_limited" ? "GitHub is busy right now. Try the history again in a few minutes." : error.message,
      };
    }
    console.error("Reading map history failed", error);
    return { ok: false, error: "Couldn't read this repository's history. Try again." };
  }
}
