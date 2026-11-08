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
import { archiveByteLimit } from "@/server/ingestion/checkout-size";
import { OpenAIKeyError } from "@/server/ai/openai";
import { type MapModel, readmePathIn } from "./ai-map";
import { WORKFLOW_PATH } from "./docs-map";
import { buildArchitecture, staticSummary } from "./build";
import { detailedMap } from "./detailed";
import { isParseable } from "./imports";
import { redactSecrets } from "./redact";
import { extractTarGz, TarLimitError } from "./tar";

export type ArchitectureOutcome =
  | { ok: true; architecture: Architecture; summary: string; aiNote: string | null }
  | { ok: false; error: string };

const RESOLVER_CONFIG = /(^|\/)((tsconfig|jsconfig)(\.[\w-]+)?\.json|go\.mod)$/;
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
  /** The person's own AI key, used for this map only. Billed to them, so it skips the monthly AI limit. */
  ownModel?: MapModel;
}): Promise<ArchitectureOutcome> {
  const limits = limitsFor(input.plan);
  const readmePath = readmePathIn(input.files.map((f) => f.path));
  const wanted = new Set(
    input.files.map((f) => f.path).filter((path) => isParseable(path) || RESOLVER_CONFIG.test(path) || WORKFLOW_PATH.test(path) || path === readmePath),
  );

  let contents: Map<string, string>;
  try {
    const github = await githubClientFor(input.userId);
    const archive = await github.downloadTarball(input.repoFullName, input.commitSha);
    contents = await extractTarGz(archive, {
      want: (path) => wanted.has(path),
      maxUnpackedBytes: archiveByteLimit(limits.maxRepoSizeMb),
      maxFileBytes: limits.maxFileSizeKb * 1024,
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
  });
  let summary = staticSummary(architecture, input.stack);
  let aiNote: string | null = null;

  const admin = createAdminClient();
  if (input.ownModel) {
    try {
      const detailed = await detailedMap(
        input.ownModel,
        {
          paths: input.files.map((f) => f.path),
          contents,
          readmePath,
          staticMap: architecture,
          stack: input.stack,
          commitSha: input.commitSha,
          snapshotId: input.snapshotId,
        },
        { rethrow: true, paidBy: "visitor" },
      );
      if (detailed) {
        architecture = detailed.architecture;
        if (detailed.summary) summary = detailed.summary;
      }
    } catch (error) {
      aiNote =
        error instanceof OpenAIKeyError
          ? `${error.message} This map comes from code analysis for now.`
          : "The AI's answer didn't match your code well enough to draw, so this map comes from code analysis. Try again.";
    }
  } else if (siteMapModel()) {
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
