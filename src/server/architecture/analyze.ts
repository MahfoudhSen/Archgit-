import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import type { Architecture } from "@/lib/architecture/types";
import { getAIProvider, isAIConfigured } from "@/server/ai";
import type { ArchitectureBrief } from "@/server/ai/provider";
import { GitHubError } from "@/server/github/client";
import { githubClientFor } from "@/server/github/connection";
import type { DetectedFramework } from "@/server/ingestion/detect";
import type { PlannedFile } from "@/server/ingestion/plan";
import { limitsFor } from "@/server/plans";
import { getMonthlyUsage } from "@/server/usage";
import { archiveByteLimit } from "@/server/ingestion/checkout-size";
import { buildArchitecture, staticSummary } from "./build";
import { isParseable } from "./imports";
import { redactSecrets } from "./redact";
import { extractTarGz, TarLimitError } from "./tar";

export type ArchitectureOutcome =
  | { ok: true; architecture: Architecture; summary: string; aiNote: string | null }
  | { ok: false; error: string };

const RESOLVER_CONFIG = /(^|\/)((tsconfig|jsconfig)(\.[\w-]+)?\.json|go\.mod)$/;
const AI_TIMEOUT_MS = 90_000;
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
}): Promise<ArchitectureOutcome> {
  const limits = limitsFor(input.plan);
  const wanted = new Set(input.files.map((f) => f.path).filter((path) => isParseable(path) || RESOLVER_CONFIG.test(path)));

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
  if (architecture.nodes.length > 0 && isAIConfigured()) {
    // Analysis counts as one AI action against the monthly plan limit (spec 32, 36).
    const usage = await getMonthlyUsage(admin, input.userId, input.plan);
    if (usage.limit !== null && usage.used >= usage.limit) {
      aiNote = "You've used this month's AI actions, so descriptions come from code analysis only.";
    } else {
      const brief: ArchitectureBrief = {
        stack: input.stack,
        languages: input.languages,
        nodes: architecture.nodes.map((n) => ({ id: n.id, name: n.name, type: n.type, layer: n.layer, files: n.files.slice(0, 25) })),
        edges: architecture.edges.map((e) => ({ source: e.source, target: e.target, relationship: e.relationship })),
        excerpts: selectExcerpts(architecture, contents),
      };
      try {
        const narration = await getAIProvider().analyzeRepository(brief, { signal: AbortSignal.timeout(AI_TIMEOUT_MS) });
        architecture = applyNarration(architecture, narration);
        if (narration.summary) summary = narration.summary;
        await admin.from("ai_usage_events").insert({
          user_id: input.userId,
          project_id: input.projectId,
          request_type: "architecture_analysis",
          model: narration.model,
          tokens_input: narration.usage.inputTokens,
          tokens_output: narration.usage.outputTokens,
        });
      } catch (error) {
        console.error("Architecture: AI descriptions failed", { projectId: input.projectId, error });
        aiNote = "AI descriptions weren't available this time, so the map uses code analysis only.";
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
