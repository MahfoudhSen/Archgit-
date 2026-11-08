import Link from "next/link";
import { FileText, Folder, Plus } from "lucide-react";

import { timeAgo } from "@/lib/format";
import { NOTES_FOLDER } from "@/lib/notes/file-name";

export type FolderNote = { id: string; file_name: string; updated_at: string; notPushed: boolean };
export type NotesProject = { id: string; name: string; notes: FolderNote[] };

/** One folder per project, each holding that project's notes. */
export function NotesFolder({ projects }: { projects: NotesProject[] }) {
  return (
    <div className="grid items-start gap-4 md:grid-cols-2" data-testid="notes-folder">
      {projects.map((project) => (
        <section key={project.id} className="bg-card min-w-0 rounded-xl border" aria-label={`Notes in ${project.name}`}>
          <div className="flex items-center gap-2 border-b px-4 py-3">
            <Folder className="text-primary size-4 shrink-0" aria-hidden />
            <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{project.name}</h2>
            <span className="text-muted-foreground shrink-0 font-mono text-xs">{NOTES_FOLDER}/</span>
          </div>
          <ul className="divide-y">
            {project.notes.map((note) => (
              <li key={note.id}>
                <Link href={`/projects/${project.id}/learning?note=${note.id}`} className="hover:bg-accent/50 flex items-center gap-2 px-4 py-2.5">
                  <FileText className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1 truncate font-mono text-xs">{note.file_name}</span>
                  {note.notPushed ? <span className="bg-warning size-1.5 shrink-0 rounded-full" title="Not pushed to GitHub yet" /> : null}
                  <span className="text-muted-foreground shrink-0 text-xs">{timeAgo(note.updated_at)}</span>
                </Link>
              </li>
            ))}
            <li>
              <Link href={`/projects/${project.id}/learning`} className="text-muted-foreground hover:bg-accent/50 hover:text-foreground flex items-center gap-2 px-4 py-2.5 text-xs">
                <Plus className="size-3.5 shrink-0" aria-hidden />
                {project.notes.length ? "Open notes" : "Write the first note"}
              </Link>
            </li>
          </ul>
        </section>
      ))}
    </div>
  );
}
