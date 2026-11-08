import type { GitHubTreeEntry } from "@/server/github/client";

/**
 * Size of the files at one commit, which is what ArchGit downloads. GitHub's
 * repository size counts every version ever committed, so it can be many times
 * larger and would turn away repositories that are fine to map.
 */
export function checkoutBytes(entries: Pick<GitHubTreeEntry, "type" | "size">[]): number {
  return entries.reduce((sum, entry) => sum + (entry.type === "blob" ? (entry.size ?? 0) : 0), 0);
}

export const megabytes = (bytes: number) => Math.max(1, Math.round(bytes / (1024 * 1024)));

/** Room for tar headers and padding on top of the files themselves. */
export const archiveByteLimit = (limitMb: number) => Math.round(limitMb * 1024 * 1024 * 1.25);
