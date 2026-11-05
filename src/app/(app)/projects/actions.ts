"use server";

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { z } from "zod";

import { parseRepoLink } from "@/lib/github-link";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { GitHubError } from "@/server/github/client";
import { deleteConnection, githubClientFor } from "@/server/github/connection";
import { revokeGrant } from "@/server/github/oauth";
import type { AnalysisResult } from "@/lib/analysis";
import { analyzeArchitecture } from "@/server/architecture/analyze";
import { ingestRepository } from "@/server/ingestion/ingest";
import { MAX_CUSTOM_PATTERNS, parseIgnoreRules } from "@/server/ingestion/filters";
import { limitsFor } from "@/server/plans";
import { requireViewer } from "@/server/session";

export type FormState = {
  error?: string;
  message?: string;
  fieldErrors?: Partial<Record<string, string>>;
};

const name = z.string().trim().min(1, "Give your project a name.").max(120, "Keep the name under 120 characters.");
const description = z
  .string()
  .trim()
  .max(2000, "Keep the description under 2000 characters.")
  .transform((value) => value || null);
const repoFullName = z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, "Choose a repository.");
const branchName = z.string().trim().min(1, "Choose a branch.").max(255);

function fieldErrors(error: z.ZodError): FormState["fieldErrors"] {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    result[key] ??= issue.message;
  }
  return result;
}

/** Server-side project cap for the user's plan (spec 32, 46). */
async function checkProjectLimit(userId: string, plan: "free" | "pro"): Promise<string | null> {
  const { maxProjects, label } = limitsFor(plan);
  if (maxProjects === null) return null;
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("projects")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if (error) return "Could not check your project count. Try again.";
  if ((count ?? 0) >= maxProjects) {
    return `The ${label} plan includes ${maxProjects} projects. Delete one to start another.`;
  }
  return null;
}

/** Loads a project through RLS, so it only resolves for its owner. */
async function ownedProject(projectId: string) {
  if (!z.guid().safeParse(projectId).success) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("projects")
    .select("id, name, github_repo_full_name, default_branch, ignore_patterns")
    .eq("id", projectId)
    .maybeSingle();
  return data;
}

/**
 * Verifies with the user's own GitHub token that they can read the repo and
 * branch, then links them to the project. Only the server writes these
 * columns (see the column grants in the Sprint 2 migration).
 */
async function linkRepository(userId: string, projectId: string, fullName: string, branch: string) {
  const github = await githubClientFor(userId);
  const repo = await github.getRepo(fullName);
  await github.getBranch(repo.full_name, branch);
  const admin = createAdminClient();
  const { error } = await admin
    .from("projects")
    .update({
      github_repo_full_name: repo.full_name,
      github_repo_id: repo.id,
      github_repo_url: repo.html_url,
      default_branch: branch,
    })
    .eq("id", projectId)
    .eq("user_id", userId);
  if (error) throw error;
  return repo;
}

function githubMessage(error: unknown, fallback: string): string {
  return error instanceof GitHubError ? error.message : fallback;
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export async function createProject(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({ name, description })
    .safeParse({ name: formData.get("name") ?? "", description: formData.get("description") ?? "" });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  const viewer = await requireViewer();
  const limitError = await checkProjectLimit(viewer.id, viewer.profile.plan);
  if (limitError) return { error: limitError };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("projects")
    .insert({ user_id: viewer.id, name: parsed.data.name, description: parsed.data.description })
    .select("id")
    .single();
  if (error) return { error: "Could not create the project. Try again." };

  redirect(`/projects/${data.id}`);
}

export async function createProjectFromRepository(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({ repo: repoFullName, branch: branchName })
    .safeParse({ repo: formData.get("repo"), branch: formData.get("branch") });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  const viewer = await requireViewer();
  const limitError = await checkProjectLimit(viewer.id, viewer.profile.plan);
  if (limitError) return { error: limitError };

  let projectId: string;
  try {
    const github = await githubClientFor(viewer.id);
    const repo = await github.getRepo(parsed.data.repo);
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("projects")
      .insert({ user_id: viewer.id, name: repo.name.slice(0, 120), description: repo.description?.slice(0, 2000) ?? null })
      .select("id")
      .single();
    if (error) return { error: "Could not create the project. Try again." };
    projectId = data.id;
    try {
      await linkRepository(viewer.id, projectId, repo.full_name, parsed.data.branch);
    } catch (error) {
      // Don't leave a half-created project behind.
      await supabase.from("projects").delete().eq("id", projectId);
      throw error;
    }
  } catch (error) {
    return { error: githubMessage(error, "Could not connect that repository. Try again.") };
  }

  // The project page starts the analysis and shows its progress.
  redirect(`/projects/${projectId}?analyze=1`);
}

/** Adds any repository the user's GitHub account can read, by link, to explore its map. */
export async function addExternalCodebase(_prev: FormState, formData: FormData): Promise<FormState> {
  const link = parseRepoLink(String(formData.get("link") ?? "").slice(0, 500));
  if (!link) return { fieldErrors: { link: "Paste a GitHub link, like https://github.com/owner/repository." } };

  const viewer = await requireViewer();
  const supabase = await createClient();

  let projectId: string;
  try {
    const github = await githubClientFor(viewer.id);
    const repo = await github.getRepo(link.fullName);
    const branch = link.branch ?? repo.default_branch;

    // Adding the same repository again opens the one already there.
    const { data: existing } = await supabase
      .from("projects")
      .select("id, default_branch")
      .eq("github_repo_id", repo.id)
      .eq("default_branch", branch)
      .limit(1)
      .maybeSingle();
    if (existing) redirect(`/projects/${existing.id}/architecture`);

    const limitError = await checkProjectLimit(viewer.id, viewer.profile.plan);
    if (limitError) return { error: limitError };

    const { data, error } = await supabase
      .from("projects")
      .insert({ user_id: viewer.id, name: repo.name.slice(0, 120), description: repo.description?.slice(0, 2000) ?? null })
      .select("id")
      .single();
    if (error) return { error: "Could not add that codebase. Try again." };
    projectId = data.id;
    try {
      await linkRepository(viewer.id, projectId, repo.full_name, branch);
      const { error: markError } = await createAdminClient()
        .from("projects")
        .update({ is_external: true })
        .eq("id", projectId)
        .eq("user_id", viewer.id);
      if (markError) throw markError;
    } catch (error) {
      await supabase.from("projects").delete().eq("id", projectId);
      throw error;
    }
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof GitHubError && error.kind === "not_found") {
      return { fieldErrors: { link: "Couldn't find that repository or branch. It may be private, or your GitHub account can't see it." } };
    }
    return { error: githubMessage(error, "Could not add that codebase. Try again.") };
  }

  // The project page starts the analysis and shows its progress.
  redirect(`/projects/${projectId}?analyze=1`);
}

// ---------------------------------------------------------------------------
// Repository
// ---------------------------------------------------------------------------

export async function connectRepository(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({ projectId: z.guid(), repo: repoFullName, branch: branchName })
    .safeParse({ projectId: formData.get("projectId"), repo: formData.get("repo"), branch: formData.get("branch") });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  const viewer = await requireViewer();
  const project = await ownedProject(parsed.data.projectId);
  if (!project) return { error: "Project not found." };

  try {
    await linkRepository(viewer.id, project.id, parsed.data.repo, parsed.data.branch);
  } catch (error) {
    return { error: githubMessage(error, "Could not connect that repository. Try again.") };
  }
  redirect(`/projects/${project.id}?analyze=1`);
}

const ANALYZE_COOLDOWN_MS = 20_000;

export async function analyzeProject(projectId: string): Promise<AnalysisResult> {
  const viewer = await requireViewer();
  const project = await ownedProject(projectId);
  if (!project) return { ok: false, error: "Project not found." };
  if (!project.github_repo_full_name) return { ok: false, error: "Connect a repository first." };

  // Basic abuse protection: one analysis at a time, with a short cooldown.
  const supabase = await createClient();
  const { data: latest } = await supabase
    .from("repository_snapshots")
    .select("status, created_at")
    .eq("project_id", project.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latest && Date.now() - new Date(latest.created_at).getTime() < ANALYZE_COOLDOWN_MS) {
    return {
      ok: false,
      error: latest.status === "running" ? "An analysis is already running." : "Give it a few seconds before analyzing again.",
    };
  }

  const ingestion = await ingestRepository({
    userId: viewer.id,
    plan: viewer.profile.plan,
    project: {
      id: project.id,
      github_repo_full_name: project.github_repo_full_name,
      default_branch: project.default_branch,
      ignore_patterns: project.ignore_patterns,
    },
  });
  if (!ingestion.ok) {
    revalidatePath(`/projects/${project.id}`, "layout");
    return ingestion;
  }

  const { details } = ingestion;
  const architecture = await analyzeArchitecture({
    userId: viewer.id,
    plan: viewer.profile.plan,
    projectId: project.id,
    snapshotId: ingestion.snapshotId,
    repoFullName: details.repoFullName,
    commitSha: details.commitSha,
    files: details.files,
    frameworks: details.frameworks,
    languages: details.languages,
    stack: ingestion.stack,
  });
  revalidatePath(`/projects/${project.id}`, "layout");

  // Only counts and messages go back to the browser.
  return {
    ok: true,
    fileCount: ingestion.fileCount,
    skippedSecretCount: ingestion.skippedSecretCount,
    stack: ingestion.stack,
    dependencyCount: ingestion.dependencyCount,
    truncated: ingestion.truncated,
    architecture: architecture.ok
      ? {
          ok: true,
          components: architecture.architecture.nodes.length,
          connections: architecture.architecture.edges.length,
          aiNote: architecture.aiNote,
        }
      : { ok: false, error: architecture.error },
  };
}

export async function disconnectGitHub(): Promise<void> {
  const viewer = await requireViewer();
  const token = await deleteConnection(viewer.id);
  if (token) await revokeGrant(token);
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function updateProjectDetails(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({ projectId: z.guid(), name, description })
    .safeParse({
      projectId: formData.get("projectId"),
      name: formData.get("name") ?? "",
      description: formData.get("description") ?? "",
    });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  await requireViewer();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("projects")
    .update({ name: parsed.data.name, description: parsed.data.description })
    .eq("id", parsed.data.projectId)
    .select("id");
  if (error || !data?.length) return { error: "Could not save. Try again." };

  revalidatePath(`/projects/${parsed.data.projectId}`, "layout");
  return { message: "Saved." };
}

export async function updateIgnoreRules(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get("projectId") ?? "");
  if (!z.guid().safeParse(projectId).success) return { error: "Project not found." };
  const { patterns, invalid } = parseIgnoreRules(String(formData.get("rules") ?? "").slice(0, 20_000));
  if (invalid.length) {
    return {
      fieldErrors: {
        rules: `These lines can't be used: ${invalid.slice(0, 3).join(", ")}. Negated patterns (starting with !) aren't supported.`,
      },
    };
  }
  if (patterns.length >= MAX_CUSTOM_PATTERNS) {
    return { fieldErrors: { rules: `Use at most ${MAX_CUSTOM_PATTERNS} rules.` } };
  }

  await requireViewer();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("projects")
    .update({ ignore_patterns: patterns })
    .eq("id", projectId)
    .select("id");
  if (error || !data?.length) return { error: "Could not save the ignore rules. Try again." };

  revalidatePath(`/projects/${projectId}`, "layout");
  return { message: "Saved. Re-analyze the project to apply them." };
}

export async function deleteProject(_prev: FormState, formData: FormData): Promise<FormState> {
  const projectId = String(formData.get("projectId") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "").trim();

  await requireViewer();
  const project = await ownedProject(projectId);
  if (!project) return { error: "Project not found." };
  if (confirmation !== project.name) {
    return { fieldErrors: { confirmation: "Type the project name exactly to confirm." } };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("projects").delete().eq("id", project.id);
  if (error) return { error: "Could not delete the project. Try again." };

  revalidatePath("/", "layout");
  redirect("/projects?deleted=1");
}
