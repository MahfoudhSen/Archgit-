import "server-only";

import type { GitHubClient } from "@/server/github/client";
import { notePath } from "@/lib/notes/file-name";

export type PushResult = { status: "pushed"; sha: string; url: string } | { status: "changed-on-github" };

/**
 * Commits a note to notes/ on the project's branch. If the file on GitHub isn't
 * the one this note last pushed, someone else changed it (or a file with this
 * name was already there), so it's only replaced when the user says so.
 */
export async function pushNote(
  github: Pick<GitHubClient, "getFileSha" | "putFile">,
  input: { repo: string; branch: string; fileName: string; content: string; pushedSha: string | null; replace: boolean },
): Promise<PushResult> {
  const path = notePath(input.fileName);
  const currentSha = await github.getFileSha(input.repo, path, input.branch);
  if (currentSha && currentSha !== input.pushedSha && !input.replace) return { status: "changed-on-github" };
  const { content } = await github.putFile(input.repo, path, {
    branch: input.branch,
    message: `${currentSha ? "Update" : "Add"} ${path}`,
    text: input.content,
    sha: currentSha,
  });
  return { status: "pushed", sha: content.sha, url: content.html_url };
}
