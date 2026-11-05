import type { Metadata } from "next";

import { NotesWorkspace } from "@/components/notes/notes-workspace";
import { createClient } from "@/lib/supabase/server";
import { getProjectOr404 } from "@/server/projects";

export const metadata: Metadata = { title: "Learning" };

export default async function ProjectLearningPage({ params, searchParams }: PageProps<"/projects/[id]/learning">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const project = await getProjectOr404(id);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("project_notes")
    .select("id, file_name, content, pushed_content, pushed_at, updated_at")
    .eq("project_id", project.id)
    .order("updated_at", { ascending: false });
  if (error) throw error;

  return (
    <NotesWorkspace
      projectId={project.id}
      initialNotes={data}
      initialNoteId={typeof query.note === "string" ? query.note : undefined}
      repo={project.github_repo_full_name}
      isExternal={project.is_external}
      branch={project.default_branch}
    />
  );
}
