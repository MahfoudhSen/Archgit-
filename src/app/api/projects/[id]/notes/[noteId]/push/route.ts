import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { githubErrorResponse } from "@/app/api/github/respond";
import { createClient } from "@/lib/supabase/server";
import { currentUserId } from "@/server/auth";
import { logEvent } from "@/server/events";
import { GitHubError } from "@/server/github/client";
import { githubClientFor } from "@/server/github/connection";
import { pushNote } from "@/server/notes/push";

type Context = { params: Promise<{ id: string; noteId: string }> };

/** Commits one note to notes/ in the project's repository, using the user's own GitHub access. */
export async function POST(request: NextRequest, { params }: Context) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const { id, noteId } = await params;
  const notFound = NextResponse.json({ error: "Note not found." }, { status: 404 });
  if (!z.guid().safeParse(id).success || !z.guid().safeParse(noteId).success) return notFound;
  const { replace } = z.object({ replace: z.boolean().default(false) }).parse(await request.json().catch(() => ({})));

  // Row Level Security limits both reads to the signed-in user's own rows.
  const supabase = await createClient();
  const [{ data: project }, { data: note }] = await Promise.all([
    supabase.from("projects").select("github_repo_full_name, default_branch, is_external").eq("id", id).maybeSingle(),
    supabase.from("project_notes").select("file_name, content, pushed_sha").eq("id", noteId).eq("project_id", id).maybeSingle(),
  ]);
  if (!project || !note) return notFound;
  if (project.is_external) {
    return NextResponse.json({ error: "Notes on other codebases stay in ArchGit." }, { status: 400 });
  }
  if (!project.github_repo_full_name || !project.default_branch) {
    return NextResponse.json({ error: "Connect a repository to this project first." }, { status: 400 });
  }

  try {
    const github = await githubClientFor(userId);
    const result = await pushNote(github, {
      repo: project.github_repo_full_name,
      branch: project.default_branch,
      fileName: note.file_name,
      content: note.content,
      pushedSha: note.pushed_sha,
      replace,
    });
    if (result.status === "changed-on-github") return NextResponse.json(result, { status: 409 });

    const pushedAt = new Date().toISOString();
    const { error } = await supabase
      .from("project_notes")
      .update({ pushed_sha: result.sha, pushed_content: note.content, pushed_at: pushedAt })
      .eq("id", noteId);
    if (error) throw error;
    logEvent({ name: "note_pushed", signedIn: true });
    return NextResponse.json({ ...result, pushedContent: note.content, pushedAt });
  } catch (error) {
    if (error instanceof GitHubError && error.kind === "forbidden") {
      return NextResponse.json({ error: "GitHub says your account can't write to this repository." }, { status: 403 });
    }
    return githubErrorResponse(error);
  }
}
