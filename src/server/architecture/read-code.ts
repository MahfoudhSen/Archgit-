import "server-only";

import { archiveByteLimit, megabytes } from "@/server/ingestion/checkout-size";
import type { PlanLimits } from "@/server/plans";
import { WORKFLOW_PATH } from "./docs-map";
import { isParseable } from "./imports";
import { extractTarGz, TarLimitError } from "./tar";

/**
 * Reads the files a map needs. Normally that's one tarball of the whole
 * repository, which is fastest. But some repositories are mostly data (years
 * of CSV files, images, models) with only a little code; their tarball is too
 * big to download, yet the code is small. For those, the needed files are
 * fetched one by one instead, so the repository can still be mapped.
 */

const RESOLVER_CONFIG = /(^|\/)((tsconfig|jsconfig)(\.[\w-]+)?\.json|go\.mod|package\.json|pyproject\.toml|requirements[\w.-]*\.txt|Pipfile)$/;
/** Shell scripts aren't analyzed for imports, but they show what runs what (a cron job running a script). */
const SHELL = /\.(sh|bash)$/;

/** Most files fetched one at a time, and their total size. */
export const ONE_BY_ONE_MAX_FILES = 400;
export const ONE_BY_ONE_MAX_BYTES = 40 * 1024 * 1024;
const CONCURRENCY = 8;

/** The files a map reads: code, path settings, workflows and the README. */
export function filesForMap(paths: string[], readmePath: string | null): string[] {
  return paths.filter(
    (path) => isParseable(path) || RESOLVER_CONFIG.test(path) || WORKFLOW_PATH.test(path) || SHELL.test(path) || path === readmePath,
  );
}

export type SizePlan = { mode: "tarball" } | { mode: "one-by-one" } | { mode: "too-big"; error: string };

/**
 * Whether to download the whole repository, fetch the needed files one by one,
 * or refuse. Only refuses when the code itself is too big to read.
 */
export function planRead(input: {
  repoBytes: number;
  needed: { path: string; size: number }[];
  limits: Pick<PlanLimits, "maxRepoSizeMb" | "maxFileSizeKb">;
}): SizePlan {
  if (input.repoBytes <= input.limits.maxRepoSizeMb * 1024 * 1024) return { mode: "tarball" };
  const maxFile = input.limits.maxFileSizeKb * 1024;
  const neededBytes = input.needed.reduce((sum, f) => sum + Math.min(f.size, maxFile), 0);
  if (input.needed.length <= ONE_BY_ONE_MAX_FILES && neededBytes <= ONE_BY_ONE_MAX_BYTES) return { mode: "one-by-one" };
  return {
    mode: "too-big",
    error: `This repository's files add up to about ${megabytes(input.repoBytes)} MB, and its code alone is too big to read (${input.needed.length} files, about ${megabytes(neededBytes)} MB). Add ignore rules in Settings for folders ArchGit can skip.`,
  };
}

export async function readRepoCode(input: {
  plan: SizePlan;
  needed: string[];
  limits: Pick<PlanLimits, "maxRepoSizeMb" | "maxFileSizeKb">;
  downloadTarball: () => Promise<ReadableStream<Uint8Array>>;
  readFile: (path: string) => Promise<string>;
}): Promise<Map<string, string>> {
  const maxFileBytes = input.limits.maxFileSizeKb * 1024;
  if (input.plan.mode === "too-big") throw new TarLimitError(input.plan.error);
  if (input.plan.mode === "tarball") {
    const wanted = new Set(input.needed);
    return extractTarGz(await input.downloadTarball(), {
      want: (path) => wanted.has(path),
      maxUnpackedBytes: archiveByteLimit(input.limits.maxRepoSizeMb),
      maxFileBytes,
    });
  }
  const contents = new Map<string, string>();
  const queue = [...input.needed];
  const worker = async () => {
    for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
      const text = await input.readFile(path).catch(() => null);
      if (text !== null) contents.set(path, text.length > maxFileBytes ? text.slice(0, maxFileBytes) : text);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  return contents;
}

/**
 * A public file's text straight from GitHub's file host, which doesn't count
 * against the API's hourly limit for guests. Only for public repositories.
 */
export function rawFileReader(fullName: string, sha: string, fetchImpl: typeof fetch = fetch) {
  const base = (process.env.GITHUB_RAW_URL || "https://raw.githubusercontent.com").replace(/\/$/, "");
  return async (path: string) => {
    const url = `${base}/${fullName}/${encodeURIComponent(sha)}/${path.split("/").map(encodeURIComponent).join("/")}`;
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`Raw file ${response.status}`);
    return response.text();
  };
}
