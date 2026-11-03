import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { githubErrorResponse } from "@/app/api/github/respond";
import { createClient } from "@/lib/supabase/server";
import { currentUserId } from "@/server/auth";
import { checkFileAccess } from "@/server/editor/file-access";
import { githubClientFor } from "@/server/github/connection";

/** Text of one analyzed file, read from GitHub on demand. Contents are never stored. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const { id } = await params;
  const path = request.nextUrl.searchParams.get("path") ?? "";
  const notFound = NextResponse.json({ error: "Project not found." }, { status: 404 });
  if (!z.guid().safeParse(id).success || !path) return notFound;

  // Row Level Security limits these reads to the signed-in user's own projects.
  const supabase = await createClient();
  const { data: project } = await supabase
    .from("projects")
    .select("id, ignore_patterns, github_repo_full_name")
    .eq("id", id)
    .maybeSingle();
  if (!project?.github_repo_full_name) return notFound;

  const { data: snapshot } = await supabase
    .from("repository_snapshots")
    .select("id, commit_sha, branch")
    .eq("project_id", id)
    .eq("status", "completed")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data: listed } = snapshot
    ? await supabase.from("repository_files").select("size_bytes").eq("snapshot_id", snapshot.id).eq("path", path).maybeSingle()
    : { data: null };

  const access = checkFileAccess(path, listed, project.ignore_patterns);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  try {
    const github = await githubClientFor(userId);
    const text = await github.getFileText(project.github_repo_full_name, path, snapshot!.commit_sha ?? snapshot!.branch);
    return NextResponse.json({ text }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return githubErrorResponse(error);
  }
}
