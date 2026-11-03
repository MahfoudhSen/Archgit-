"use client";

import { useMemo, useState, type FormEvent } from "react";
import { ChevronDown, ChevronRight, FilePlus2, RotateCcw, Search, Trash2 } from "lucide-react";

import { cn } from "@/lib/utils";

const MAX_ROWS = 1500;

type Row = { path: string; name: string; depth: number; folder: boolean };

function buildRows(paths: string[], opened: Set<string>): Row[] {
  const seen = new Set<string>();
  const rows: Row[] = [];
  const sorted = [...paths].sort((a, b) => {
    const aParts = a.split("/");
    const bParts = b.split("/");
    for (let i = 0; i < Math.min(aParts.length, bParts.length); i++) {
      if (aParts[i] === bParts[i]) continue;
      const aFolder = i < aParts.length - 1;
      const bFolder = i < bParts.length - 1;
      if (aFolder !== bFolder) return aFolder ? -1 : 1;
      return aParts[i].localeCompare(bParts[i]);
    }
    return aParts.length - bParts.length;
  });
  for (const path of sorted) {
    const parts = path.split("/");
    let visible = true;
    for (let i = 0; i < parts.length - 1 && visible; i++) {
      const folder = parts.slice(0, i + 1).join("/");
      if (!seen.has(folder)) {
        seen.add(folder);
        rows.push({ path: folder, name: parts[i], depth: i, folder: true });
      }
      visible = opened.has(folder);
    }
    if (visible) rows.push({ path, name: parts[parts.length - 1], depth: parts.length - 1, folder: false });
  }
  return rows;
}

type Props = {
  repoFiles: Set<string>;
  paths: string[];
  modified: Set<string>;
  active: string | null;
  onOpen(path: string): void;
  onCreate(path: string): void;
  /** Drops local edits, or deletes a file that only exists locally. */
  onDiscard(path: string): void;
};

export function Explorer({ repoFiles, paths, modified, active, onOpen, onCreate, onDiscard }: Props) {
  const [opened, setOpened] = useState(() => {
    const parts = active?.split("/") ?? [];
    return new Set(parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join("/")));
  });
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return paths.filter((path) => path.toLowerCase().includes(q)).map((path) => ({ path, name: path, depth: 0, folder: false }));
    }
    return buildRows(paths, opened);
  }, [paths, opened, query]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const path = (draft ?? "").trim();
    if (!path || path.startsWith("/") || path.endsWith("/") || path.split("/").some((part) => part === "." || part === ".." || part === "")) {
      setError("Use a path like src/app.ts.");
      return;
    }
    if (paths.includes(path)) {
      setError(`${path} already exists.`);
      return;
    }
    onCreate(path);
    const parts = path.split("/");
    setOpened((current) => new Set([...current, ...parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join("/"))]));
    setDraft(null);
    setError(null);
  };

  return (
    <aside className="flex h-full min-h-0 flex-col" aria-label="Files">
      <div className="flex h-10 shrink-0 items-center gap-2 border-b pr-1.5 pl-3">
        <Search className="text-muted-foreground size-3.5 shrink-0" aria-hidden />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Find a file"
          aria-label="Find a file"
          className="placeholder:text-muted-foreground h-full min-w-0 flex-1 bg-transparent text-sm outline-none"
        />
        <button
          type="button"
          aria-label="New file"
          title="New file"
          className="text-muted-foreground hover:bg-accent hover:text-foreground grid size-7 shrink-0 place-items-center rounded-md"
          onClick={() => {
            setDraft("");
            setError(null);
          }}
        >
          <FilePlus2 className="size-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-auto py-1 text-sm">
        {draft !== null ? (
          <form onSubmit={submit} className="px-2 py-1.5">
            <input
              autoFocus
              aria-label="New file path"
              value={draft}
              placeholder="src/app.ts"
              onChange={(event) => {
                setDraft(event.target.value);
                setError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setDraft(null);
                  setError(null);
                }
              }}
              className="border-primary bg-background w-full rounded-md border px-2 py-1 font-mono text-xs outline-none"
            />
            {error ? <p role="status" className="text-destructive mt-1 text-xs">{error}</p> : null}
          </form>
        ) : null}

        {rows.slice(0, MAX_ROWS).map((row) => {
          const indent = { paddingLeft: 8 + row.depth * 12 };
          if (row.folder) {
            const isOpen = opened.has(row.path);
            return (
              <button
                key={`d:${row.path}`}
                type="button"
                style={indent}
                aria-expanded={isOpen}
                className="text-muted-foreground hover:text-foreground flex h-7 w-full items-center gap-1 pr-2 text-left"
                onClick={() =>
                  setOpened((current) => {
                    const next = new Set(current);
                    if (isOpen) next.delete(row.path);
                    else next.add(row.path);
                    return next;
                  })
                }
              >
                {isOpen ? <ChevronDown className="size-3.5 shrink-0" /> : <ChevronRight className="size-3.5 shrink-0" />}
                <span className="truncate">{row.name}</span>
              </button>
            );
          }

          const isLocal = !repoFiles.has(row.path);
          const isModified = modified.has(row.path);
          if (confirming === row.path) {
            return (
              <div key={row.path} style={indent} className="bg-muted flex h-7 items-center gap-2 pr-2 text-xs">
                <span className="min-w-0 flex-1 truncate">{isLocal ? "Delete this file?" : "Discard your edits?"}</span>
                <button
                  type="button"
                  className="text-destructive font-medium hover:underline"
                  onClick={() => {
                    onDiscard(row.path);
                    setConfirming(null);
                  }}
                >
                  {isLocal ? "Delete" : "Discard"}
                </button>
                <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setConfirming(null)}>
                  Keep
                </button>
              </div>
            );
          }

          return (
            <div key={row.path} className={cn("group flex h-7 items-center pr-1", row.path === active ? "bg-accent" : "hover:bg-accent/50")}>
              <button
                type="button"
                style={{ paddingLeft: indent.paddingLeft + (query ? 0 : 18) }}
                aria-current={row.path === active ? "page" : undefined}
                title={row.path}
                className={cn("flex h-full min-w-0 flex-1 items-center gap-1.5 text-left", row.path === active && "text-primary font-medium")}
                onClick={() => onOpen(row.path)}
              >
                <span className="truncate">{row.name}</span>
                {isLocal ? <span className="text-muted-foreground shrink-0 text-xs">local</span> : null}
                {!isLocal && isModified ? <span className="bg-warning size-1.5 shrink-0 rounded-full" title="Edited in this browser" /> : null}
              </button>
              {isLocal || isModified ? (
                <button
                  type="button"
                  aria-label={isLocal ? `Delete ${row.name}` : `Discard edits to ${row.name}`}
                  title={isLocal ? "Delete" : "Discard edits"}
                  className="text-muted-foreground hover:bg-muted hover:text-foreground hidden size-6 shrink-0 place-items-center rounded-md group-focus-within:grid group-hover:grid"
                  onClick={() => setConfirming(row.path)}
                >
                  {isLocal ? <Trash2 className="size-3.5" /> : <RotateCcw className="size-3.5" />}
                </button>
              ) : null}
            </div>
          );
        })}
        {rows.length === 0 ? <p className="text-muted-foreground px-3 py-2">{query ? "No files match." : "No files yet. Add one with the new file button."}</p> : null}
        {rows.length > MAX_ROWS ? <p className="text-muted-foreground px-3 py-2 text-xs">Showing {MAX_ROWS} of {rows.length}. Search to narrow down.</p> : null}
      </div>
    </aside>
  );
}
