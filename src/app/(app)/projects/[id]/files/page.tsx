import type { Metadata } from "next";
import { FolderTree } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { FileList } from "@/components/project/file-list";
import { createClient } from "@/lib/supabase/server";
import { getLatestCompletedSnapshot, getProjectOr404 } from "@/server/projects";

export const metadata: Metadata = { title: "Files" };

export default async function ProjectFilesPage({ params }: PageProps<"/projects/[id]/files">) {
  const { id } = await params;
  const project = await getProjectOr404(id);
  const snapshot = await getLatestCompletedSnapshot(project.id);

  if (!snapshot) {
    return (
      <EmptyState
        icon={<FolderTree />}
        title="No files yet"
        description="Connect and analyze a repository to browse the files Vilopran can see."
      />
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("repository_files")
    .select("path, size_bytes, language")
    .eq("snapshot_id", snapshot.id)
    .order("path")
    .limit(5000);
  if (error) throw error;

  return <FileList files={data} />;
}
