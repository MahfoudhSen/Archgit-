import type { Metadata } from "next";

import { EditorLoader } from "@/components/editor/editor-loader";
import { createClient } from "@/lib/supabase/server";
import { getLatestCompletedSnapshot, getProjectOr404 } from "@/server/projects";

export const metadata: Metadata = { title: "Editor" };

export default async function ProjectEditorPage({ params }: PageProps<"/projects/[id]/editor">) {
  const { id } = await params;
  const project = await getProjectOr404(id);
  const snapshot = await getLatestCompletedSnapshot(project.id);

  let files: string[] = [];
  if (snapshot) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("repository_files")
      .select("path")
      .eq("snapshot_id", snapshot.id)
      .order("path")
      .limit(5000);
    if (error) throw error;
    files = data.map((file) => file.path);
  }

  return <EditorLoader projectId={project.id} repoFiles={files} serverRunner={Boolean(process.env.CODE_RUNNER_URL)} />;
}
