import "server-only";

import type { Architecture } from "@/lib/architecture/types";
import { MAP_REVISION, parseArchitecture } from "@/lib/architecture/types";
import type { RepoLink } from "@/lib/github-link";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { type MapModel, readmePathIn } from "@/server/architecture/ai-map";
import { WORKFLOW_PATH } from "@/server/architecture/docs-map";
import { buildArchitecture, staticSummary } from "@/server/architecture/build";
import { detailedMap } from "@/server/architecture/detailed";
import { isParseable } from "@/server/architecture/imports";
import { extractTarGz, TarLimitError } from "@/server/architecture/tar";
import { GitHubClient, GitHubError } from "@/server/github/client";
import { detectFrameworks, parseManifest, selectManifestPaths, stackSummary, type Dependency } from "@/server/ingestion/detect";
import { archiveByteLimit, checkoutBytes, megabytes } from "@/server/ingestion/checkout-size";
import { planIngestion } from "@/server/ingestion/plan";
import { limitsFor } from "@/server/plans";

const RESOLVER_CONFIG = /(^|\/)((tsconfig|jsconfig)(\.[\w-]+)?\.json|go\.mod)$/;

export type PublicMap = { repo: string; branch: string; repoUrl: string; architecture: Architecture; summary: string };
export type PublicMapResult = ({ ok: true } & PublicMap) | { ok: false; error: string };

export type MapCache = {
  get(repo: string, branch: string): Promise<{ commitSha: string; architecture: unknown; summary: string | null } | null>;
  put(repo: string, branch: string, commitSha: string, architecture: Architecture, summary: string): Promise<void>;
};

const NOT_FOUND = "Couldn't find that public repository or branch. Guests can only map public repositories, so sign in with GitHub for private ones.";

/**
 * Maps a public repository without an account. Private repositories are refused
 * even if the server's token could read them, and nothing runs but the same
 * read-only analysis signed-in users get. An unchanged commit is served from the
 * cache, so only new work spends the visitor's allowance.
 */
export async function getPublicMap(
  link: RepoLink,
  deps: {
    github: Pick<GitHubClient, "getRepo" | "getBranch" | "getTree" | "getFileText" | "downloadTarball">;
    cache: MapCache;
    allowNewAnalysis: () => boolean | Promise<boolean>;
    /** When set, guests get the detailed map; otherwise the code-analysis map. */
    ai?: MapModel | null;
  },
): Promise<PublicMapResult> {
  const { github, cache } = deps;
  try {
    const repo = await github.getRepo(link.fullName);
    if (repo.private) return { ok: false, error: NOT_FOUND };
    const branchName = link.branch ?? repo.default_branch;
    const branch = await github.getBranch(repo.full_name, branchName);
    const sha = branch.commit.sha;
    const cacheKey = repo.full_name.toLowerCase();
    const result = (architecture: Architecture, summary: string): PublicMapResult => ({
      ok: true,
      repo: repo.full_name,
      branch: branchName,
      repoUrl: repo.html_url,
      architecture,
      summary,
    });

    const cached = await cache.get(cacheKey, branchName).catch(() => null);
    if (cached?.commitSha === sha) {
      const architecture = parseArchitecture(cached.architecture as Json);
      // A code-analysis map saved before AI was switched on is made again in detail.
      const current = (architecture?.revision ?? 1) >= MAP_REVISION;
      if (architecture && current && (!deps.ai || architecture.source === "ai")) return result(architecture, cached.summary ?? "");
    }

    if (!(await deps.allowNewAnalysis())) {
      return { ok: false, error: "You've mapped a lot of codebases recently. Wait a while, or sign in with GitHub to keep going." };
    }

    const code = await readPublicCode(github, repo.full_name, sha);
    if (!code.ok) return code;
    const { paths, contents, readmePath, frameworks } = code;
    let architecture = code.staticMap;
    let summary = code.summary;
    if (deps.ai) {
      const detailed = await detailedMap(deps.ai, {
        paths,
        contents,
        readmePath,
        staticMap: architecture,
        stack: stackSummary(frameworks),
        commitSha: sha,
        snapshotId: null,
      }, { paidBy: "site" });
      if (detailed) ({ architecture, summary } = detailed);
    }
    await cache.put(cacheKey, branchName, sha, architecture, summary).catch((error) => console.error("Public map cache write failed", error));
    return result(architecture, summary);
  } catch (error) {
    if (error instanceof GitHubError) {
      if (error.kind === "not_found" || error.kind === "unauthorized" || error.kind === "forbidden") return { ok: false, error: NOT_FOUND };
      if (error.kind === "rate_limited") return { ok: false, error: "ArchGit has hit GitHub's limit for guests. Try again later, or sign in with GitHub." };
      return { ok: false, error: error.message };
    }
    if (error instanceof TarLimitError) return { ok: false, error: error.message };
    console.error("Public map failed", error);
    return { ok: false, error: "Couldn't map this repository. Try again." };
  }
}

type GuestGitHub = Pick<GitHubClient, "getRepo" | "getBranch" | "getTree" | "getFileText" | "downloadTarball">;

/** Reads a public repository's code at one commit and builds its code-analysis map. */
export async function readPublicCode(github: GuestGitHub, fullName: string, sha: string) {
  const limits = limitsFor("free");
  const tree = await github.getTree(fullName, sha);
  const bytes = checkoutBytes(tree.tree);
  if (bytes > limits.maxRepoSizeMb * 1024 * 1024) {
    return { ok: false as const, error: `The files in this repository add up to about ${megabytes(bytes)} MB. ArchGit can map up to ${limits.maxRepoSizeMb} MB.` };
  }
  const plan = planIngestion(tree.tree, {
    ignorePatterns: [],
    limits: { maxFilesAnalyzed: limits.maxFilesAnalyzed, maxFileSizeKb: limits.maxFileSizeKb },
  });
  if (!plan.files.length) return { ok: false as const, error: "This repository has no source files to map." };

  const paths = plan.files.map((file) => file.path);
  const manifests = await Promise.all(
    selectManifestPaths(paths).map((path) =>
      github.getFileText(fullName, path, sha).then((text) => ({ path, text })).catch(() => null),
    ),
  );
  const dependencies: Dependency[] = manifests.flatMap((entry) => (entry ? parseManifest(entry.path, entry.text) : []));
  const frameworks = detectFrameworks(paths, dependencies);

  // Taken from the whole tree: curated lists often have a README too large to analyze as code.
  const readmePath = readmePathIn(tree.tree.filter((entry) => entry.type === "blob").map((entry) => entry.path));
  const wanted = new Set([
    ...paths.filter((path) => isParseable(path) || RESOLVER_CONFIG.test(path) || WORKFLOW_PATH.test(path)),
    ...(readmePath ? [readmePath] : []),
  ]);
  const contents = await extractTarGz(await github.downloadTarball(fullName, sha), {
    want: (path) => wanted.has(path),
    maxUnpackedBytes: archiveByteLimit(limits.maxRepoSizeMb),
    maxFileBytes: limits.maxFileSizeKb * 1024,
  });

  const staticMap = buildArchitecture({ files: plan.files, contents, frameworks, commitSha: sha, snapshotId: null });
  return {
    ok: true as const,
    paths,
    contents,
    readmePath,
    frameworks,
    staticMap,
    summary: staticSummary(staticMap, stackSummary(frameworks)),
  };
}

/** Plain words for problems reading a public repository. */
export function publicReadError(error: unknown): string {
  if (error instanceof GitHubError) {
    if (error.kind === "not_found" || error.kind === "unauthorized" || error.kind === "forbidden") return NOT_FOUND;
    if (error.kind === "rate_limited") return "ArchGit has hit GitHub's limit for guests. Try again later, or sign in with GitHub.";
    return error.message;
  }
  if (error instanceof TarLimitError) return error.message;
  console.error("Reading a public repository failed", error);
  return "Couldn't read this repository. Try again.";
}

export const databaseMapCache: MapCache = {
  async get(repo, branch) {
    const { data } = await createAdminClient()
      .from("public_repo_maps")
      .select("commit_sha, architecture, summary")
      .eq("repo_full_name", repo)
      .eq("branch", branch)
      .maybeSingle();
    return data ? { commitSha: data.commit_sha, architecture: data.architecture, summary: data.summary } : null;
  },
  async put(repo, branch, commitSha, architecture, summary) {
    const { error } = await createAdminClient().from("public_repo_maps").upsert({
      repo_full_name: repo,
      branch,
      commit_sha: commitSha,
      architecture: architecture as unknown as Json,
      summary,
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;
  },
};

/** Optional server token with public access only, for GitHub's higher rate limit. */
export const guestGitHubClient = () => new GitHubClient(process.env.GITHUB_PUBLIC_TOKEN || null);
