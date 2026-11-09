import type { GitHubTreeEntry } from "@/server/github/client";
import { languageForPath } from "./detect";
import { createFileFilter } from "./filters";

export type IngestionLimits = {
  maxFilesAnalyzed: number;
  maxFileSizeKb: number;
};

export type PlannedFile = { path: string; sha: string; size: number; language: string | null };

export type IngestionPlan = {
  files: PlannedFile[];
  skipped: { ignored: number; secret: number; tooLarge: number; overLimit: number };
  totalBytes: number;
};

/**
 * Decides which files from a repository tree are kept (spec 19, 46):
 * secrets out, ignored paths out, oversized files out, then the plan's file
 * cap, keeping shallower paths first since they say most about structure.
 */
export function planIngestion(
  tree: GitHubTreeEntry[],
  options: { ignorePatterns: string[]; limits: IngestionLimits },
): IngestionPlan {
  const classify = createFileFilter(options.ignorePatterns);
  const maxBytes = options.limits.maxFileSizeKb * 1024;
  const skipped = { ignored: 0, secret: 0, tooLarge: 0, overLimit: 0 };
  const kept: PlannedFile[] = [];

  for (const entry of tree) {
    if (entry.type !== "blob") continue;
    // Symlinks and submodules carry no useful content.
    if (entry.mode === "120000") continue;
    const verdict = classify(entry.path);
    if (verdict === "secret") {
      skipped.secret += 1;
      continue;
    }
    if (verdict === "ignored") {
      skipped.ignored += 1;
      continue;
    }
    const size = entry.size ?? 0;
    if (size > maxBytes) {
      skipped.tooLarge += 1;
      continue;
    }
    kept.push({ path: entry.path, sha: entry.sha, size, language: languageForPath(entry.path) });
  }

  // When there are more files than the plan reads, the code that makes up the
  // app comes first, then other app files (data, docs pages), then tests, docs
  // and examples. A repo with thousands of data files still gets its code read.
  kept.sort(
    (a, b) =>
      readPriority(a.path) - readPriority(b.path) ||
      a.path.split("/").length - b.path.split("/").length ||
      a.path.localeCompare(b.path),
  );
  const files = kept.slice(0, options.limits.maxFilesAnalyzed);
  skipped.overLimit = kept.length - files.length;
  files.sort((a, b) => a.path.localeCompare(b.path));

  return { files, skipped, totalBytes: files.reduce((sum, file) => sum + file.size, 0) };
}

const SUPPORT = /(^|\/)(tests?|__tests__|spec|specs|e2e|fixtures?|benchmarks?|docs?|docs_src|documentation|examples?|samples?|\.github)(\/|$)|(^|\/)(test_[^/]*|[^/]*_test\.\w+|[^/]*\.(test|spec)\.\w+)$/i;

/** 1 for tests, docs, examples and CI files; 0 for everything else. */
export function supportRank(path: string): number {
  return SUPPORT.test(path) ? 1 : 0;
}

/** Code files a map reads, by extension. Kept here so ingestion doesn't depend on the analyzer. */
const CODE = /\.(m|c)?(j|t)sx?$|\.(vue|svelte|astro|py|go|java|kt|kts|scala|rb|php|rs|cs|swift)$|(^|\/)(tsconfig[\w.-]*\.json|jsconfig[\w.-]*\.json|go\.mod|package\.json|pyproject\.toml|requirements\.txt)$/i;

/** 0 app code, 1 other app files, 2 support code, 3 other support files. */
export function readPriority(path: string): number {
  return supportRank(path) * 2 + (CODE.test(path) ? 0 : 1);
}
