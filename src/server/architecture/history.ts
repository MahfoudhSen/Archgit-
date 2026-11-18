import "server-only";

import type { GitHubClient } from "@/server/github/client";

/**
 * How a repository grew: a handful of moments spread evenly across its commit
 * history, and which of the map's files existed at each one. The browser turns
 * that into which parts and connections existed, so this works for any map,
 * including a detailed map that only lives in the visitor's tab.
 */

export const MAX_POINTS = 12;
export const MAX_PATHS = 3000;
const CONCURRENCY = 4;

export type HistoryPoint = {
  sha: string;
  date: string;
  /** The first line of the commit message. */
  message: string;
  /** How many files the repository had then. */
  fileCount: number;
  /** True when GitHub returned only part of the file list (very large repositories). */
  partial: boolean;
};

export type MapHistory = {
  /** Oldest first; the last one is the commit the map was made from. */
  points: HistoryPoint[];
  /** How many commits the branch has in total, up to the mapped commit. */
  totalCommits: number;
  /** For each file asked about, "1" or "0" per point: whether it existed then. */
  files: Record<string, string>;
};

/** Which commits to show: evenly spaced from the first (page = total) to the newest (page 1). */
export function samplePages(total: number, count = MAX_POINTS): number[] {
  if (total <= 0) return [];
  const n = Math.min(count, total);
  if (n === 1) return [1];
  const pages = new Set<number>();
  for (let i = 0; i < n; i++) pages.add(Math.round(total - (i * (total - 1)) / (n - 1)));
  return [...pages].sort((a, b) => b - a);
}

async function inBatches<T, R>(items: T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < items.length; i = next++) results[i] = await run(items[i]!);
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  return results;
}

export async function readMapHistory(input: {
  github: GitHubClient;
  fullName: string;
  /** The commit the map was made from. */
  sha: string;
  paths: string[];
  maxPoints?: number;
}): Promise<MapHistory> {
  const wanted = [...new Set(input.paths)].slice(0, MAX_PATHS);
  const { pages: totalCommits } = await input.github.commitPage(input.fullName, input.sha, 1, 1);
  const pages = samplePages(totalCommits, input.maxPoints ?? MAX_POINTS);

  const points = await inBatches(pages, async (page) => {
    const { commits } = await input.github.commitPage(input.fullName, input.sha, page, 1);
    const commit = commits[0];
    if (!commit) return null;
    const tree = await input.github.getTree(input.fullName, commit.commit.tree.sha);
    const blobs = new Set(tree.tree.filter((entry) => entry.type === "blob").map((entry) => entry.path));
    return {
      point: {
        sha: commit.sha,
        date: commit.commit.committer?.date ?? commit.commit.author?.date ?? "",
        message: (commit.commit.message.split("\n")[0] ?? "").slice(0, 140),
        fileCount: blobs.size,
        partial: tree.truncated,
      } satisfies HistoryPoint,
      blobs,
    };
  });

  const found = points.filter((p): p is NonNullable<typeof p> => p !== null);
  const files: Record<string, string> = {};
  for (const path of wanted) files[path] = found.map((p) => (p.blobs.has(path) ? "1" : "0")).join("");
  return { points: found.map((p) => p.point), totalCommits, files };
}
