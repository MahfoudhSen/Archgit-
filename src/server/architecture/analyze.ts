import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import type { Architecture } from "@/lib/architecture/types";
import { siteMapModel } from "@/server/ai";
import { GitHubError } from "@/server/github/client";
import { githubClientFor } from "@/server/github/connection";
import type { DetectedFramework } from "@/server/ingestion/detect";
import type { PlannedFile } from "@/server/ingestion/plan";
import { limitsFor } from "@/server/plans";
import { getMonthlyUsage } from "@/server/usage";
import { readmePathIn } from "./ai-map";
import { filesForMap, planRead, readRepoCode } from "./read-code";
import { buildArchitecture, staticSummary } from "./build";
import { detailedMap } from "./detailed";
import { redactSecrets } from "./redact";
import { TarLimitError } from "./tar";

export type ArchitectureOutcome =
  | { ok: true; architecture: Architecture; summary: string; aiNote: string | null }
  | { ok: false; error: string };

const EXCERPT_LINES = 60;
const EXCERPT_CHARS = 2_500;
const EXCERPTS_TOTAL_CHARS = 40_000;

/** Short, redacted excerpts: up to two files per component, smallest paths first. */
export function selectExcerpts(architecture: Architecture, contents: Map<string, string>) {
  const excerpts: { path: string; content: string }[] = [];
  let total = 0;
  for (const node of architecture.nodes) {
    const candidates = node.files
      .filter((path) => contents.has(path))
      .sort((a, b) => a.split("/").length - b.split("/").length || a.length - b.length)
      .slice(0, 2);
    for (const path of candidates) {
      const lines = contents.get(path)!.split("\n").slice(0, EXCERPT_LINES).join("\n").slice(0, EXCERPT_CHARS);
      if (total + lines.length > EXCERPTS_TOTAL_CHARS) return excerpts;
      excerpts.push({ path, content: redactSecrets(lines) });
      total += lines.length;
    }
  }
  return excerpts;
}

/** Applies the model's names and descriptions to the static map. Structure is never changed. */
export function applyNarration(
  architecture: Architecture,
  narration: { nodes: { id: string; name: string; description: string; concepts: string[] }[] },
): Architecture {
  const byId = new Map(narration.nodes.map((n) => [n.id, n]));
  return {
    ...architecture,
    source: "static+ai",
    nodes: architecture.nodes.map((node) => {
      const text = byId.get(node.id);
      if (!text) return node;
      return { ...node, name: text.name, description: text.description, concepts: text.concepts.length ? text.concepts : node.concepts };
    }),
  };
}

/**
 * Import analysis -> architecture inference -> project summary -> stored
 * architecture (spec 18). Reads code from one GitHub tarball, keeping only
 * files that passed the ingestion filters, so secrets are never read.
 */
export async function analyzeArchitecture(input: {
  userId: string;
  plan: "free" | "pro";
  projectId: string;
  snapshotId: string;
  repoFullName: string;
  commitSha: string;
  files: PlannedFile[];
  frameworks: DetectedFramework[];
  languages: string[];
  stack: string | null;
  /** Size of every file at the commit; decides tarball or file-by-file reading. */
  repoBytes?: number;
  /** Every listable file in the repository, for the file tree beside the map. */
  allPaths?: string[];
  /** Secret files left out of allPaths. */
  hiddenFiles?: number;
}): Promise<ArchitectureOutcome> {
  const limits = limitsFor(input.plan);
  const readmePath = readmePathIn(input.files.map((f) => f.path));
  const needed = filesForMap(input.files.map((f) => f.path), readmePath);
  const sizes = new Map(input.files.map((f) => [f.path, f.size]));
  const sizePlan = planRead({ repoBytes: input.repoBytes ?? 0, needed: needed.map((path) => ({ path, size: sizes.get(path) ?? 0 })), limits });

  let contents: Map<string, string>;
  try {
    const github = await githubClientFor(input.userId);
    contents = await readRepoCode({
      plan: sizePlan,
      needed,
      limits,
      downloadTarball: () => github.downloadTarball(input.repoFullName, input.commitSha),
      readFile: (path) => github.getFileText(input.repoFullName, path, input.commitSha),
    });
  } catch (error) {
    if (error instanceof GitHubError || error instanceof TarLimitError) return { ok: false, error: error.message };
    console.error("Architecture: reading the repository failed", { projectId: input.projectId, error });
    return { ok: false, error: "Could not read the repository's code to map its architecture. Try again." };
  }

  let architecture = buildArchitecture({
    files: input.files,
    contents,
    frameworks: input.frameworks,
    commitSha: input.commitSha,
    snapshotId: input.snapshotId,
    allPaths: input.allPaths,
    hiddenFiles: input.hiddenFiles,
  });
  let summary = staticSummary(architecture, input.stack);
  let aiNote: string | null = null;

  const admin = createAdminClient();
  if (siteMapModel()) {
    // Analysis counts as one AI action against the monthly plan limit (spec 32, 36).
    const usage = await getMonthlyUsage(admin, input.userId, input.plan);
    if (usage.limit !== null && usage.used >= usage.limit) {
      aiNote = "You've used this month's AI actions, so descriptions come from code analysis only.";
    } else {
      const detailed = await detailedMap(siteMapModel()!, {
        paths: input.files.map((f) => f.path),
        contents,
        readmePath,
        staticMap: architecture,
        stack: input.stack,
        commitSha: input.commitSha,
        snapshotId: input.snapshotId,
      });
      if (detailed) {
        architecture = detailed.architecture;
        if (detailed.summary) summary = detailed.summary;
        await admin.from("ai_usage_events").insert({
          user_id: input.userId,
          project_id: input.projectId,
          request_type: "architecture_analysis",
          model: detailed.model,
          tokens_input: detailed.usage.inputTokens,
          tokens_output: detailed.usage.outputTokens,
        });
      } else {
        aiNote = "The detailed map wasn't available this time, so this map comes from code analysis only.";
      }
    }
  }

  const { error } = await admin
    .from("projects")
    .update({ architecture_state: architecture as unknown as Json, project_summary: summary })
    .eq("id", input.projectId)
    .eq("user_id", input.userId);
  if (error) {
    console.error("Architecture: saving failed", { projectId: input.projectId, error });
    return { ok: false, error: "Could not save the architecture. Try again." };
  }

  return { ok: true, architecture, summary, aiNote };
}
