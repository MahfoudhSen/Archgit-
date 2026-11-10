"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { mapCostUsd } from "@/lib/ai-pricing";
import type { Architecture } from "@/lib/architecture/types";
import { parseRepoLink } from "@/lib/github-link";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/database.types";
import { AI_MAP_JSON_SCHEMA, AI_MAP_SYSTEM, buildAiMapPrompt, readmePathIn, toArchitecture } from "@/server/architecture/ai-map";
import { buildArchitecture, staticSummary } from "@/server/architecture/build";
import { filesForMap, planRead, readRepoCode } from "@/server/architecture/read-code";
import { TarLimitError } from "@/server/architecture/tar";
import { signTicket, verifyTicket } from "@/server/architecture/ticket";
import { currentUserId } from "@/server/auth";
import { logEvent } from "@/server/events";
import { allowGuestAnalysis, clientIp } from "@/server/explore/guest-limit";
import { guestGitHubClient, publicReadError, readPublicCode } from "@/server/explore/public-map";
import { GitHubError } from "@/server/github/client";
import { githubClientFor } from "@/server/github/connection";
import type { DetectedFramework } from "@/server/ingestion/detect";
import { stackSummary } from "@/server/ingestion/detect";
import { checkoutBytes } from "@/server/ingestion/checkout-size";
import { limitsFor } from "@/server/plans";

/*
 * Detailed maps with the visitor's own AI key, without the key ever reaching
 * this server: prepareDetailedMap returns the prompt, the browser sends it to
 * Claude or OpenAI itself, and finishDetailedMap checks the answer against the
 * repository before it is shown or saved.
 */

export type DetailTarget = { kind: "guest"; repo: string; branch: string } | { kind: "project"; projectId: string };

export type PreparedDetail =
  | { ok: true; ticket: string; system: string; prompt: string; jsonSchema: Record<string, unknown> }
  | { ok: false; error: string };

function prompt(input: {
  paths: string[];
  contents: Map<string, string>;
  readmePath: string | null;
  staticMap: Architecture;
  frameworks: DetectedFramework[];
}) {
  const readmeText = input.readmePath ? input.contents.get(input.readmePath) : undefined;
  return buildAiMapPrompt({
    paths: input.paths,
    contents: new Map([...input.contents].filter(([path]) => path !== input.readmePath)),
    readme: input.readmePath && readmeText ? { path: input.readmePath, text: readmeText } : null,
    staticMap: input.staticMap,
    stack: stackSummary(input.frameworks),
  });
}

export async function prepareDetailedMap(target: DetailTarget): Promise<PreparedDetail> {
  if (target.kind === "guest") {
    const link = parseRepoLink(String(target.repo ?? "").slice(0, 200));
    const branch = String(target.branch ?? "").slice(0, 200);
    if (!link || !branch) return { ok: false, error: "That isn't a GitHub repository link." };
    if (!(await allowGuestAnalysis(clientIp(await headers())))) {
      return { ok: false, error: "You've mapped a lot of codebases recently. Wait a while, or sign in with GitHub to keep going." };
    }
    try {
      const github = guestGitHubClient();
      const repo = await github.getRepo(link.fullName);
      if (repo.private) return { ok: false, error: "Guests can only map public repositories." };
      const sha = (await github.getBranch(repo.full_name, branch)).commit.sha;
      const code = await readPublicCode(github, repo.full_name, sha);
      if (!code.ok) return code;
      return {
        ok: true,
        ticket: signTicket({
          kind: "guest",
          repo: repo.full_name,
          branch,
          projectId: null,
          snapshotId: null,
          commitSha: sha,
          readmePath: code.readmePath,
          paths: code.paths,
          summary: code.summary,
        }),
        system: AI_MAP_SYSTEM,
        prompt: prompt(code),
        jsonSchema: AI_MAP_JSON_SCHEMA as unknown as Record<string, unknown>,
      };
    } catch (error) {
      return { ok: false, error: publicReadError(error) };
    }
  }

  const userId = await currentUserId();
  if (!userId) return { ok: false, error: "Sign in again to make a detailed map." };
  if (!z.guid().safeParse(target.projectId).success) return { ok: false, error: "Project not found." };
  const supabase = await createClient();
  // Row Level Security limits both reads to the signed-in owner's rows.
  const [{ data: project }, { data: profile }] = await Promise.all([
    supabase.from("projects").select("id, github_repo_full_name").eq("id", target.projectId).maybeSingle(),
    supabase.from("profiles").select("plan").eq("id", userId).maybeSingle(),
  ]);
  if (!project?.github_repo_full_name) return { ok: false, error: "Project not found." };
  const { data: snapshot } = await supabase
    .from("repository_snapshots")
    .select("id, commit_sha, frameworks")
    .eq("project_id", project.id)
    .eq("status", "completed")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!snapshot?.commit_sha) return { ok: false, error: "Analyze the repository first, then make a detailed map." };
  const { data: fileRows } = await supabase
    .from("repository_files")
    .select("path, sha, size_bytes, language")
    .eq("snapshot_id", snapshot.id)
    .limit(5000);
  const files = (fileRows ?? []).map((f) => ({ path: f.path, sha: f.sha, size: f.size_bytes, language: f.language }));
  if (!files.length) return { ok: false, error: "Analyze the repository first, then make a detailed map." };

  const limits = limitsFor(profile?.plan === "pro" ? "pro" : "free");
  const paths = files.map((f) => f.path);
  const readmePath = readmePathIn(paths);
  const needed = filesForMap(paths, readmePath);
  const sizes = new Map(files.map((f) => [f.path, f.size]));
  const fullName = project.github_repo_full_name;
  const commitSha = snapshot.commit_sha;
  try {
    const github = await githubClientFor(userId);
    const tree = await github.getTree(fullName, commitSha);
    const sizePlan = planRead({ repoBytes: checkoutBytes(tree.tree), needed: needed.map((path) => ({ path, size: sizes.get(path) ?? 0 })), limits });
    const contents = await readRepoCode({
      plan: sizePlan,
      needed,
      limits,
      downloadTarball: () => github.downloadTarball(fullName, commitSha),
      readFile: (path) => github.getFileText(fullName, path, commitSha),
    });
    const frameworks = (Array.isArray(snapshot.frameworks) ? snapshot.frameworks : []) as unknown as DetectedFramework[];
    const staticMap = buildArchitecture({ files, contents, frameworks, commitSha: snapshot.commit_sha, snapshotId: snapshot.id });
    return {
      ok: true,
      ticket: signTicket({
        kind: "project",
        repo: project.github_repo_full_name,
        branch: null,
        projectId: project.id,
        snapshotId: snapshot.id,
        commitSha: snapshot.commit_sha,
        readmePath,
        paths,
        summary: staticSummary(staticMap, stackSummary(frameworks)),
      }),
      system: AI_MAP_SYSTEM,
      prompt: prompt({ paths, contents, readmePath, staticMap, frameworks }),
      jsonSchema: AI_MAP_JSON_SCHEMA as unknown as Record<string, unknown>,
    };
  } catch (error) {
    if (error instanceof GitHubError || error instanceof TarLimitError) return { ok: false, error: error.message };
    console.error("Preparing a detailed map failed", error);
    return { ok: false, error: "Couldn't read the repository's code. Try again." };
  }
}

const answerSchema = z.object({
  ticket: z.string().max(200_000),
  text: z.string().max(400_000),
  model: z.string().max(80),
  usage: z.object({ inputTokens: z.number().int().nonnegative(), outputTokens: z.number().int().nonnegative() }),
});

export type FinishedDetail = { ok: true; architecture: Architecture; summary: string } | { ok: false; error: string };

/**
 * Checks the AI's answer against the repository the ticket names. A guest's
 * map is returned to show in their browser only, since its text came from the
 * browser; a project's map is saved for its owner.
 */
export async function finishDetailedMap(input: z.input<typeof answerSchema>): Promise<FinishedDetail> {
  const parsed = answerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "The AI's answer was too large to use. Try again." };
  const ticket = verifyTicket(parsed.data.ticket);
  if (!ticket) return { ok: false, error: "This took too long. Start the detailed map again." };

  let json: unknown;
  try {
    json = JSON.parse(parsed.data.text);
  } catch {
    return { ok: false, error: "The AI's answer was cut off. Try again, or choose the Most accurate model." };
  }
  const mapped = toArchitecture(json, {
    paths: ticket.paths,
    readmePath: ticket.readmePath,
    commitSha: ticket.commitSha,
    snapshotId: ticket.snapshotId,
  });
  if (!mapped) return { ok: false, error: "The AI's answer didn't match this repository well enough to draw. Try again." };
  const { usage, model } = parsed.data;
  mapped.architecture.generation = { model, ...usage, costUsd: mapCostUsd(model, usage), paidBy: "visitor" };
  const summary = mapped.summary || ticket.summary;
  logEvent({ name: "detailed_map", signedIn: ticket.kind === "project", repo: ticket.kind === "guest" ? ticket.repo : null, detail: model });

  if (ticket.kind === "project") {
    const userId = await currentUserId();
    if (!userId || !ticket.projectId) return { ok: false, error: "Sign in again to save this map." };
    // The owner check runs on the signed-in user's own client; the write uses the
    // server role only after it passes, limited to that user's row.
    const { data: owned } = await (await createClient()).from("projects").select("id").eq("id", ticket.projectId).maybeSingle();
    if (!owned) return { ok: false, error: "Project not found." };
    const { error } = await createAdminClient()
      .from("projects")
      .update({ architecture_state: mapped.architecture as unknown as Json, project_summary: summary })
      .eq("id", ticket.projectId)
      .eq("user_id", userId);
    if (error) {
      console.error("Saving a detailed map failed", error);
      return { ok: false, error: "Couldn't save the map. Try again." };
    }
    revalidatePath(`/projects/${ticket.projectId}`, "layout");
  }
  return { ok: true, architecture: mapped.architecture, summary };
}
