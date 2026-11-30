"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, File, Folder, FolderOpen, Search, X } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * The repository's files as on GitHub, beside the map: every folder open to
 * start with. A file that belongs to a part of the map lights that part up
 * when pointed at and opens it when clicked; files outside the map's parts
 * (settings, lock files, assets) are greyed out.
 */

type Dir = { name: string; path: string; dirs: Map<string, Dir>; files: string[] };

function buildTree(paths: string[]): Dir {
  const root: Dir = { name: "", path: "", dirs: new Map(), files: [] };
  for (const path of paths) {
    const parts = path.split("/");
    let dir = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const name = parts[i]!;
      let next = dir.dirs.get(name);
      if (!next) {
        next = { name, path: parts.slice(0, i + 1).join("/"), dirs: new Map(), files: [] };
        dir.dirs.set(name, next);
      }
      dir = next;
    }
    dir.files.push(path);
  }
  return root;
}

/** Folders whose files all belong to one part of the map, like on the homepage. */
function folderParts(root: Dir, partOf: ReadonlyMap<string, string>): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: Dir): string | null | undefined => {
    // undefined: no files yet; null: files from several parts (or none on the map).
    let part: string | null | undefined;
    const meet = (next: string | null | undefined) => {
      if (next === undefined) return;
      part = part === undefined ? next : part === next ? part : null;
    };
    for (const child of dir.dirs.values()) meet(walk(child));
    for (const file of dir.files) meet(partOf.get(file) ?? null);
    if (dir.path && part) out.set(dir.path, part);
    return part;
  };
  walk(root);
  return out;
}

type Row = { kind: "dir"; dir: Dir; depth: number } | { kind: "file"; path: string; depth: number };

/** The visible rows: folders first, then files, skipping the inside of closed folders. */
function flatten(root: Dir, closed: ReadonlySet<string>): Row[] {
  const rows: Row[] = [];
  const walk = (dir: Dir, depth: number) => {
    const dirs = [...dir.dirs.values()].sort((a, b) => a.name.localeCompare(b.name));
    for (const child of dirs) {
      rows.push({ kind: "dir", dir: child, depth });
      if (!closed.has(child.path)) walk(child, depth + 1);
    }
    for (const path of [...dir.files].sort((a, b) => a.localeCompare(b))) rows.push({ kind: "file", path, depth });
  };
  walk(root, 0);
  return rows;
}

function allDirs(root: Dir): string[] {
  const out: string[] = [];
  const walk = (dir: Dir) => {
    for (const child of dir.dirs.values()) {
      out.push(child.path);
      walk(child);
    }
  };
  walk(root);
  return out;
}

type Props = {
  paths: string[];
  /** Which part of the map each file belongs to. */
  partOf: ReadonlyMap<string, string>;
  /** The part being pointed at or selected on the map; its files light up. */
  activePart: string | null;
  onPoint: (partId: string | null) => void;
  onOpen: (partId: string) => void;
  /** Shown when the map was made before file lists were kept. */
  partial?: boolean;
  /** What a folder row points at; by default, the part all its files belong to. */
  folderPart?: (path: string) => string | undefined;
  /** Secret files (.env…) left out on purpose. */
  hidden?: number;
  /** Files to mark as connected to the active one, and how. */
  marks?: ReadonlyMap<string, "uses" | "used-by">;
  className?: string;
};

export const FileTree = memo(function FileTree({ paths, partOf, activePart, onPoint, onOpen, partial, folderPart: folderPartOf, marks, hidden, className }: Props) {
  const [filter, setFilter] = useState("");
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const list = useRef<HTMLUListElement>(null);

  const query = filter.trim().toLowerCase();
  const shown = useMemo(() => (query ? paths.filter((p) => p.toLowerCase().includes(query)) : paths), [paths, query]);
  const tree = useMemo(() => buildTree(shown), [shown]);
  // While filtering, every matching folder stays open.
  const rows = useMemo(() => flatten(tree, query ? new Set() : closed), [tree, closed, query]);
  const wholeFolders = useMemo(() => folderParts(buildTree(paths), partOf), [paths, partOf]);
  const mapped = useMemo(() => paths.filter((p) => partOf.has(p)).length, [paths, partOf]);

  // When a part is chosen on the map, bring its first file into view.
  useEffect(() => {
    if (!activePart || !list.current) return;
    const first = list.current.querySelector<HTMLElement>(`[data-part="${CSS.escape(activePart)}"]`);
    first?.scrollIntoView({ block: "nearest" });
  }, [activePart]);

  const toggle = (path: string) =>
    setClosed((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  return (
    <div className={cn("bg-card flex min-h-0 flex-col rounded-xl border", className)}>
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5">
        <div className="min-w-0">
          <p className="text-sm font-medium">Files</p>
          <p className="text-muted-foreground truncate text-[11px]">
            {paths.length.toLocaleString()} files, {mapped.toLocaleString()} on the map
          </p>
        </div>
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={() => setClosed(new Set())}
            className="text-muted-foreground hover:text-foreground hover:bg-accent grid size-7 place-items-center rounded-md"
            aria-label="Open every folder"
            title="Open every folder"
          >
            <ChevronsUpDown className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => setClosed(new Set(allDirs(buildTree(paths))))}
            className="text-muted-foreground hover:text-foreground hover:bg-accent grid size-7 place-items-center rounded-md"
            aria-label="Close every folder"
            title="Close every folder"
          >
            <ChevronsDownUp className="size-4" />
          </button>
        </div>
      </div>
      <label className="relative mx-3 mt-2.5 block">
        <span className="sr-only">Filter files</span>
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2" aria-hidden />
        <input
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Filter files"
          className="bg-background focus-visible:ring-ring/50 h-8 w-full rounded-md border pr-7 pl-8 text-xs outline-none focus-visible:ring-2"
          spellCheck={false}
        />
        {filter ? (
          <button
            type="button"
            onClick={() => setFilter("")}
            className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2"
            aria-label="Clear filter"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </label>
      {hidden ? (
        <p className="text-muted-foreground mx-3 mt-2 text-[11px] leading-snug" title="Files like .env hold passwords and keys">
          {hidden} secret file{hidden === 1 ? " is" : "s are"} hidden (.env and similar), so their passwords and keys stay private.
        </p>
      ) : null}
      {partial ? (
        <p className="text-muted-foreground mx-3 mt-2 text-[11px]">Showing the files on the map. Re-analyze to list every file.</p>
      ) : null}
      <ul
        ref={list}
        className="mt-1.5 min-h-0 flex-1 overflow-auto pb-2 font-mono text-[12px] leading-[22px]"
        aria-label="Repository files"
        // One listener for every row keeps a big repository quick.
        onMouseOver={(event) => {
          const row = (event.target as HTMLElement).closest<HTMLElement>("[data-file]");
          onPoint(row?.dataset.part ?? null);
        }}
        onMouseLeave={() => onPoint(null)}
      >
        {rows.length === 0 ? <li className="text-muted-foreground px-3 py-2 font-sans text-xs">No files match.</li> : null}
        {rows.map((row) => {
          const indent = { paddingLeft: `${10 + row.depth * 14}px` };
          if (row.kind === "dir") {
            const open = query ? true : !closed.has(row.dir.path);
            const Chevron = open ? ChevronDown : ChevronRight;
            const Icon = open ? FolderOpen : Folder;
            const folderPart = folderPartOf ? folderPartOf(row.dir.path) : wholeFolders.get(row.dir.path);
            return (
              <li key={`d:${row.dir.path}`}>
                <button
                  type="button"
                  data-file
                  data-part={folderPart}
                  onClick={() => toggle(row.dir.path)}
                  aria-expanded={open}
                  title={row.dir.path}
                  className={cn(
                    "hover:bg-accent/60 flex w-full items-center gap-1 pr-3 text-left",
                    folderPart !== undefined && folderPart === activePart && "bg-primary/15 text-foreground",
                  )}
                  style={indent}
                >
                  <Chevron className="text-muted-foreground size-3 shrink-0" aria-hidden />
                  <Icon className="size-3.5 shrink-0 text-[var(--layer-frontend)]/70" aria-hidden />
                  <span className="truncate">{row.dir.name}</span>
                </button>
              </li>
            );
          }
          const part = partOf.get(row.path);
          const lit = part !== undefined && part === activePart;
          const mark = marks?.get(row.path);
          const name = row.path.slice(row.path.lastIndexOf("/") + 1);
          return (
            <li key={`f:${row.path}`}>
              <button
                type="button"
                data-file
                data-part={part}
                disabled={!part}
                onClick={() => part && onOpen(part)}
                onFocus={() => onPoint(part ?? null)}
                title={part ? row.path : `${row.path} (not part of the map)`}
                className={cn(
                  "flex w-full items-center gap-1.5 pr-3 text-left",
                  part ? "hover:bg-accent/60" : "text-muted-foreground/50",
                  lit && "bg-primary/15 text-foreground",
                  !lit && mark === "uses" && "bg-[color-mix(in_oklch,var(--layer-frontend)_16%,transparent)] text-foreground",
                  !lit && mark === "used-by" && "bg-[color-mix(in_oklch,var(--layer-data)_16%,transparent)] text-foreground",
                  activePart !== null && part && !lit && !mark && "text-muted-foreground",
                )}
                style={{ paddingLeft: `${24 + row.depth * 14}px` }}
              >
                <File className={cn("size-3.5 shrink-0", lit ? "text-primary" : "opacity-60")} aria-hidden />
                <span className="truncate">{name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
});
