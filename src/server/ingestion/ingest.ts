import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { GitHubError } from "@/server/github/client";
import { githubClientFor } from "@/server/github/connection";
import { limitsFor } from "@/server/plans";
import {
  type DetectedFramework,
  type Dependency,
  detectFrameworks,
  parseManifest,
  primaryLanguage,
  selectManifestPaths,
  stackSummary,
  summarizeLanguages,
} from "./detect";
import { readmePathIn } from "@/server/architecture/ai-map";
import { filesForMap, planRead } from "@/server/architecture/read-code";
import { checkoutBytes } from "./checkout-size";
import { hiddenSecretCount, listedFiles } from "./filters";
import { type PlannedFile, planIngestion } from "./plan";

export type IngestionResult =
  | {
      ok: true;
      snapshotId: string;
      fileCount: number;
      skippedSecretCount: number;
      language: string | null;
      stack: string | null;
      frameworks: string[];
      dependencyCount: number;
      truncated: boolean;
      /** Server-side details for the next pipeline steps. Never send these to the client. */
      details: {
        repoFullName: string;
        commitSha: string;
        files: PlannedFile[];
        frameworks: DetectedFramework[];
        languages: string[];
        /** Size of every file at the commit, which decides how the code is downloaded. */
        repoBytes: number;
        /** Every listable file in the repository, for the file tree beside the map. */
        allPaths: string[];
        /** Secret files left out of allPaths. */
        hiddenFiles: number;
      };
    }
  | { ok: false; error: string };

const KEEP_SNAPSHOTS = 3;
const FILE_INSERT_BATCH = 1000;

/**
 * Repository ingestion (spec 18): repo -> file discovery -> language and
 * framework detection -> dependency analysis. Runs as the requesting user's
 * GitHub token; writes results with the service role, always scoped to a
 * project the caller has already been verified to own.
 */
export async function ingestRepository(input: {
  userId: string;
  plan: "free" | "pro";
  project: { id: string; github_repo_full_name: string; default_branch: string | null; ignore_patterns: string[] };
}): Promise<IngestionResult> {
  const { userId, project } = input;
  const limits = limitsFor(input.plan);
  const admin = createAdminClient();
  const branchName = project.default_branch;
  if (!branchName) return { ok: false, error: "Choose a branch to analyze first." };

  const { data: snapshot, error: createError } = await admin
    .from("repository_snapshots")
    .insert({ project_id: project.id, user_id: userId, repo_full_name: project.github_repo_full_name, branch: branchName })
    .select("id")
    .single();
  if (createError) return { ok: false, error: "Could not start the analysis. Try again." };

  const fail = async (message: string): Promise<IngestionResult> => {
    await admin
      .from("repository_snapshots")
      .update({ status: "failed", error: message, completed_at: new Date().toISOString() })
      .eq("id", snapshot.id);
    return { ok: false, error: message };
  };

  try {
    const github = await githubClientFor(userId);
    const repo = await github.getRepo(project.github_repo_full_name);

    const branch = await github.getBranch(repo.full_name, branchName);
    const tree = await github.getTree(repo.full_name, branch.commit.sha);
    const repoBytes = checkoutBytes(tree.tree);
    const plan = planIngestion(tree.tree, {
      ignorePatterns: project.ignore_patterns,
      limits: { maxFilesAnalyzed: limits.maxFilesAnalyzed, maxFileSizeKb: limits.maxFileSizeKb },
    });
    // A huge repository is fine when its code is small: the code is then read file by file.
    const needed = new Set(filesForMap(plan.files.map((f) => f.path), readmePathIn(plan.files.map((f) => f.path))));
    const sizePlan = planRead({ repoBytes, needed: plan.files.filter((f) => needed.has(f.path)), limits });
    if (sizePlan.mode === "too-big") return fail(sizePlan.error);
    if (plan.files.length === 0) {
      return fail("No source files were found to analyze on this branch after applying the ignore rules.");
    }

    // Dependency analysis: read a handful of manifests (already secret-filtered).
    const paths = plan.files.map((file) => file.path);
    const manifests = selectManifestPaths(paths);
    const texts = await Promise.all(
      manifests.map((path) =>
        github
          .getFileText(repo.full_name, path, branch.commit.sha)
          .then((text) => ({ path, text }))
          .catch(() => null),
      ),
    );
    const dependencies: Dependency[] = texts
      .filter((entry): entry is { path: string; text: string } => Boolean(entry))
      .flatMap(({ path, text }) => parseManifest(path, text));

    const languages = summarizeLanguages(plan.files);
    const frameworks = detectFrameworks(paths, dependencies);
    const language = primaryLanguage(languages) ?? repo.language;
    const stack = stackSummary(frameworks);

    for (let i = 0; i < plan.files.length; i += FILE_INSERT_BATCH) {
      const { error } = await admin.from("repository_files").insert(
        plan.files.slice(i, i + FILE_INSERT_BATCH).map((file) => ({
          snapshot_id: snapshot.id,
          project_id: project.id,
          path: file.path,
          sha: file.sha,
          size_bytes: file.size,
          language: file.language,
        })),
      );
      if (error) throw error;
    }

    const skippedCount = plan.skipped.ignored + plan.skipped.tooLarge + plan.skipped.overLimit;
    const completedAt = new Date().toISOString();
    const { error: snapshotError } = await admin
      .from("repository_snapshots")
      .update({
        status: "completed",
        commit_sha: branch.commit.sha,
        file_count: plan.files.length,
        total_bytes: plan.totalBytes,
        skipped_count: skippedCount,
        skipped_secret_count: plan.skipped.secret,
        truncated: tree.truncated || plan.skipped.overLimit > 0,
        languages: languages.slice(0, 12) as unknown as Json,
        frameworks: frameworks as unknown as Json,
        dependencies: dependencies.slice(0, 500) as unknown as Json,
        completed_at: completedAt,
      })
      .eq("id", snapshot.id);
    if (snapshotError) throw snapshotError;

    const { error: projectError } = await admin
      .from("projects")
      .update({ language, framework: stack, last_analyzed_at: completedAt })
      .eq("id", project.id)
      .eq("user_id", userId);
    if (projectError) throw projectError;

    // Keep a short history; older manifests go with their snapshots.
    const { data: old } = await admin
      .from("repository_snapshots")
      .select("id")
      .eq("project_id", project.id)
      .order("created_at", { ascending: false })
      .range(KEEP_SNAPSHOTS, KEEP_SNAPSHOTS + 50);
    if (old?.length) {
      await admin
        .from("repository_snapshots")
        .delete()
        .in(
          "id",
          old.map((row) => row.id),
        );
    }

    return {
      ok: true,
      snapshotId: snapshot.id,
      fileCount: plan.files.length,
      skippedSecretCount: plan.skipped.secret,
      language,
      stack,
      frameworks: frameworks.map((f) => f.name),
      dependencyCount: dependencies.length,
      truncated: tree.truncated || plan.skipped.overLimit > 0,
      details: {
        repoFullName: repo.full_name,
        commitSha: branch.commit.sha,
        files: plan.files,
        frameworks,
        languages: languages.slice(0, 6).map((l) => l.language),
        repoBytes,
        allPaths: listedFiles(tree.tree),
        hiddenFiles: hiddenSecretCount(tree.tree),
      },
    };
  } catch (error) {
    if (error instanceof GitHubError) return fail(error.message);
    console.error("Repository ingestion failed", { projectId: project.id, error });
    return fail("Something went wrong while analyzing the repository. Try again.");
  }
}
