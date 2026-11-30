"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CircleCheck, Download, FilePlus2, Trash2, UploadCloud } from "lucide-react";
import ReactMarkdown from "react-markdown";

import { createNote, deleteNote, saveNote, type Note } from "@/app/(app)/projects/[id]/learning/actions";
import { needsReconnect, ReconnectGitHubButton } from "@/components/project/github-problem";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NOTES_FOLDER, notePath } from "@/lib/notes/file-name";
import { cn } from "@/lib/utils";

const SAVE_DELAY_MS = 700;

type Props = { projectId: string; initialNotes: Note[]; initialNoteId?: string; repo: string | null; branch: string | null; isExternal?: boolean };
type SaveState = "saved" | "saving" | "unsaved" | "failed";
type PushState =
  | { kind: "idle" }
  | { kind: "pushing" }
  | { kind: "pushed"; url: string }
  | { kind: "changed" }
  | { kind: "failed"; message: string };

export function NotesWorkspace({ projectId, initialNotes, initialNoteId, repo, branch, isExternal = false }: Props) {
  const [notes, setNotes] = useState(initialNotes);
  const [activeId, setActiveId] = useState(initialNotes.find((note) => note.id === initialNoteId)?.id ?? initialNotes[0]?.id ?? null);
  const [naming, setNaming] = useState(initialNotes.length === 0);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [view, setView] = useState<"write" | "preview">("write");
  const [save, setSave] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [push, setPush] = useState<PushState>({ kind: "idle" });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<{ id: string; content: string } | null>(null);

  const active = notes.find((note) => note.id === activeId) ?? null;

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const next = pending.current;
    if (!next) return true;
    pending.current = null;
    setSave("saving");
    const result = await saveNote(next.id, next.content);
    if (result.error) {
      // Keep it queued, so the next save or push retries instead of losing it.
      pending.current ??= next;
      setSave("failed");
      setSaveError(result.error);
      return false;
    }
    setSave(pending.current ? "unsaved" : "saved");
    setSaveError(null);
    return true;
  }, []);

  // Don't lose the last few keystrokes when leaving the page.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (pending.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      void flush();
    };
  }, [flush]);

  const edit = (content: string) => {
    if (!active) return;
    setNotes((current) => current.map((note) => (note.id === active.id ? { ...note, content } : note)));
    pending.current = { id: active.id, content };
    setSave("unsaved");
    setPush({ kind: "idle" });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  const select = async (id: string) => {
    await flush();
    setActiveId(id);
    setPush({ kind: "idle" });
    setConfirmDelete(false);
    setView("write");
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    await flush();
    const result = await createNote(projectId, name);
    if (result.error || !result.note) {
      setNameError(result.error ?? "Couldn't create the note. Try again.");
      return;
    }
    setNotes((current) => [result.note!, ...current]);
    setActiveId(result.note.id);
    setName("");
    setNameError(null);
    setNaming(false);
    setPush({ kind: "idle" });
    setConfirmDelete(false);
    setView("write");
  };

  const remove = async () => {
    if (!active) return;
    if (pending.current?.id === active.id) {
      pending.current = null;
      if (timer.current) clearTimeout(timer.current);
    }
    const result = await deleteNote(active.id);
    if (result.error) {
      setSaveError(result.error);
      return;
    }
    const remaining = notes.filter((note) => note.id !== active.id);
    setNotes(remaining);
    setActiveId(remaining[0]?.id ?? null);
    setNaming(remaining.length === 0);
    setConfirmDelete(false);
    setSave("saved");
    setPush({ kind: "idle" });
  };

  const download = () => {
    if (!active) return;
    const url = URL.createObjectURL(new Blob([active.content], { type: "text/markdown" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = active.file_name;
    link.click();
    URL.revokeObjectURL(url);
  };

  const pushToGitHub = async (replace = false) => {
    if (!active) return;
    setPush({ kind: "pushing" });
    if (!(await flush())) {
      setPush({ kind: "failed", message: "Your latest edits didn't save, so nothing was pushed. Try again." });
      return;
    }
    try {
      const response = await fetch(`/api/projects/${projectId}/notes/${active.id}/push`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ replace }),
      });
      const body = (await response.json()) as { status?: string; url?: string; error?: string; pushedContent?: string; pushedAt?: string };
      if (body.status === "changed-on-github") {
        setPush({ kind: "changed" });
      } else if (!response.ok || !body.url) {
        setPush({ kind: "failed", message: body.error ?? "Couldn't push this note. Try again." });
      } else {
        setNotes((current) =>
          current.map((note) =>
            note.id === active.id ? { ...note, pushed_content: body.pushedContent ?? note.content, pushed_at: body.pushedAt ?? null } : note,
          ),
        );
        setPush({ kind: "pushed", url: body.url });
      }
    } catch {
      setPush({ kind: "failed", message: "Couldn't reach ArchGit. Check your connection and try again." });
    }
  };

  // Back from reconnecting GitHub: push the note that was waiting.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || !active) return;
    const noteId = active.id;
    const timer = setTimeout(() => {
      resumed.current = true;
      if (takePendingPush(projectId) === noteId) void pushToGitHub();
    }, 0);
    return () => clearTimeout(timer);
    // Only once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);

  const canPush = Boolean(repo && branch && !isExternal);
  const hasUnpushed = active ? active.content !== active.pushed_content : false;
  const saveLabel = { saved: "Saved", saving: "Saving", unsaved: "Saving soon", failed: "Not saved" }[save];

  return (
    <div className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]" data-testid="notes">
      <aside className="space-y-2" aria-label="Your notes">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium">Notes</h2>
          <Button size="sm" variant="outline" onClick={() => setNaming(true)}>
            <FilePlus2 />
            New note
          </Button>
        </div>
        {naming ? (
          <form onSubmit={create} className="space-y-1.5">
            <Input
              autoFocus
              aria-label="Note name"
              placeholder="what-i-learned"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setNameError(null);
              }}
            />
            {nameError ? (
              <p role="alert" className="text-destructive text-xs">
                {nameError}
              </p>
            ) : null}
            <div className="flex gap-1.5">
              <Button type="submit" size="sm">
                Create note
              </Button>
              {notes.length ? (
                <Button type="button" size="sm" variant="ghost" onClick={() => setNaming(false)}>
                  Cancel
                </Button>
              ) : null}
            </div>
          </form>
        ) : null}
        <ul className="space-y-0.5">
          {notes.map((note) => (
            <li key={note.id}>
              <button
                type="button"
                aria-current={note.id === activeId ? "page" : undefined}
                onClick={() => void select(note.id)}
                className={cn(
                  "hover:bg-accent flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left font-mono text-xs",
                  note.id === activeId && "bg-accent font-medium",
                )}
              >
                <span className="min-w-0 flex-1 truncate">{note.file_name}</span>
                {!isExternal && note.content !== note.pushed_content ? (
                  <span className="bg-warning size-1.5 shrink-0 rounded-full" title="Not pushed to GitHub yet" />
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      </aside>

      {active ? (
        <section className="bg-card min-w-0 overflow-hidden rounded-xl border" aria-label={active.file_name}>
          <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-sm">{notePath(active.file_name)}</p>
              <p className="text-muted-foreground text-xs" role="status" data-testid="save-state">
                {saveLabel}
                {isExternal ? ", stays in ArchGit" : hasUnpushed ? ", not pushed to GitHub yet" : ", on GitHub"}
              </p>
            </div>
            <div role="tablist" aria-label="Note view" className="bg-muted flex rounded-md p-0.5 text-xs">
              {(["write", "preview"] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  role="tab"
                  aria-selected={view === item}
                  onClick={() => setView(item)}
                  className={cn("rounded px-2.5 py-1", view === item ? "bg-background font-medium" : "text-muted-foreground")}
                >
                  {item === "write" ? "Write" : "Preview"}
                </button>
              ))}
            </div>
            <Button size="icon" variant="ghost" className="size-8" aria-label="Download as .md file" title="Download as .md file" onClick={download}>
              <Download />
            </Button>
            <Button size="icon" variant="ghost" className="size-8" aria-label="Delete note" title="Delete note" onClick={() => setConfirmDelete(true)}>
              <Trash2 />
            </Button>
          </div>

          {confirmDelete ? (
            <div className="bg-muted flex flex-wrap items-center gap-2 border-b px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                Delete {active.file_name} from ArchGit?{active.pushed_at ? " The copy on GitHub stays." : ""}
              </span>
              <Button size="sm" variant="destructive" onClick={() => void remove()}>
                Delete note
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                Keep note
              </Button>
            </div>
          ) : null}

          {view === "write" ? (
            <textarea
              aria-label={`Text of ${active.file_name}`}
              value={active.content}
              onChange={(event) => edit(event.target.value)}
              placeholder={"# What I learned\n\nWrite in Markdown. Your note saves as you type."}
              spellCheck
              className="placeholder:text-muted-foreground block h-[min(58vh,560px)] min-h-72 w-full resize-none bg-transparent p-4 font-mono text-sm leading-6 outline-none"
            />
          ) : (
            <div data-testid="preview" className="vp-markdown h-[min(58vh,560px)] min-h-72 overflow-auto p-4 text-sm leading-6">
              {active.content.trim() ? <ReactMarkdown>{active.content}</ReactMarkdown> : <p className="text-muted-foreground">Nothing written yet.</p>}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 border-t px-3 py-2.5">
            {canPush ? (
              <Button size="sm" disabled={push.kind === "pushing" || !hasUnpushed} onClick={() => void pushToGitHub()}>
                <UploadCloud />
                {push.kind === "pushing" ? "Pushing" : "Push to GitHub"}
              </Button>
            ) : null}
            <p className="text-muted-foreground min-w-0 flex-1 text-xs" data-testid="push-state">
              {isExternal ? (
                "This is someone else's codebase, so notes stay in ArchGit. Download one to keep a copy."
              ) : !repo || !branch ? (
                "Connect a repository in Overview to push notes to GitHub."
              ) : push.kind === "pushed" ? (
                <span className="text-success inline-flex items-center gap-1.5">
                  <CircleCheck className="size-3.5" />
                  Pushed.{" "}
                  <a href={push.url} target="_blank" rel="noreferrer" className="underline">
                    View on GitHub
                  </a>
                </span>
              ) : push.kind === "failed" ? (
                <span className="text-destructive" role="alert">
                  {push.message}
                  {needsReconnect(push.message) && active ? (
                    // GitHub stopped accepting the saved access: sign in with GitHub again,
                    // then come back here and push this note automatically.
                    <span className="mt-2 block" onClickCapture={() => rememberPendingPush(projectId, active.id)}>
                      <ReconnectGitHubButton next={typeof window === "undefined" ? `/projects/${projectId}` : window.location.pathname + window.location.search} />
                    </span>
                  ) : null}
                </span>
              ) : (
                <>
                  Commits to <span className="font-mono">{NOTES_FOLDER}/</span> in {repo} on {branch}. Anyone who can see the repository can read it.
                </>
              )}
            </p>
            {saveError && push.kind !== "failed" ? (
              <p role="alert" className="text-destructive w-full text-xs">
                {saveError}
              </p>
            ) : null}
            {push.kind === "changed" ? (
              <div className="bg-muted flex w-full flex-wrap items-center gap-2 rounded-md p-2 text-xs" role="alert">
                <span className="min-w-0 flex-1">
                  {notePath(active.file_name)} on GitHub is different from your last push, so nothing was overwritten.
                </span>
                <Button size="sm" variant="destructive" onClick={() => void pushToGitHub(true)}>
                  Replace GitHub&apos;s copy
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPush({ kind: "idle" })}>
                  Keep GitHub&apos;s copy
                </Button>
              </div>
            ) : null}
          </div>
        </section>
      ) : (
        <section className="text-muted-foreground grid min-h-72 place-items-center rounded-xl border border-dashed p-8 text-center text-sm">
          <p className="max-w-[40ch]">Name your first note to start writing. Notes are Markdown files you can push to a notes folder on GitHub.</p>
        </section>
      )}
    </div>
  );
}

const PENDING_PUSH = "archgit:push-after-reconnect";

/** Remembers which note to push once GitHub is reconnected (this tab only). */
function rememberPendingPush(projectId: string, noteId: string) {
  try {
    sessionStorage.setItem(PENDING_PUSH, JSON.stringify({ projectId, noteId, at: Date.now() }));
  } catch {
    // Without storage, the person just presses Push again.
  }
}

/** The note waiting to be pushed for this project, if it was asked for in the last 10 minutes. */
function takePendingPush(projectId: string): string | null {
  try {
    const raw = sessionStorage.getItem(PENDING_PUSH);
    if (!raw) return null;
    sessionStorage.removeItem(PENDING_PUSH);
    const pending = JSON.parse(raw) as { projectId?: string; noteId?: string; at?: number };
    if (pending.projectId !== projectId || !pending.noteId || !pending.at || Date.now() - pending.at > 10 * 60 * 1000) return null;
    return pending.noteId;
  } catch {
    return null;
  }
}
