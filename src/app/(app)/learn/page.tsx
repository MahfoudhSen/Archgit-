import Link from "next/link";
import type { Metadata } from "next";
import { Folder } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { PageContainer, PageHeader } from "@/components/app/page-header";
import { NotesFolder } from "@/components/notes/notes-folder";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Notes" };

export default async function LearnPage() {
  await requireViewer();
  const supabase = await createClient();
  const [projects, notes] = await Promise.all([
    supabase.from("projects").select("id, name, is_external").order("name"),
    supabase
      .from("project_notes")
      .select("id, project_id, file_name, content, pushed_content, updated_at")
      .order("updated_at", { ascending: false }),
  ]);
  if (projects.error) throw projects.error;
  if (notes.error) throw notes.error;

  const folders = projects.data.map((project) => ({
    ...project,
    notes: notes.data
      .filter((note) => note.project_id === project.id)
      .map((note) => ({ id: note.id, file_name: note.file_name, updated_at: note.updated_at, notPushed: !project.is_external && note.content !== note.pushed_content })),
  }));

  return (
    <PageContainer>
      <PageHeader title="Your notes" description="Each project has its own notes folder. Open a note to edit it or push it to GitHub." />
      {folders.length ? (
        <NotesFolder projects={folders} />
      ) : (
        <EmptyState icon={<Folder />} title="No projects yet" description="Create a project, then write notes in its Learning tab.">
          <Button asChild>
            <Link href="/projects/new">Create a project</Link>
          </Button>
        </EmptyState>
      )}
    </PageContainer>
  );
}
