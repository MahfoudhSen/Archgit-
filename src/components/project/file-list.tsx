"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";

import { Input } from "@/components/ui/input";

export type FileRow = { path: string; size_bytes: number; language: string | null };

const SHOW = 500;

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function FileList({ files }: { files: FileRow[] }) {
  const [query, setQuery] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? files.filter((file) => file.path.toLowerCase().includes(q)) : files;
  }, [files, query]);

  return (
    <div className="space-y-3">
      <div className="relative max-w-sm">
        <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
        <Input
          className="pl-9"
          placeholder="Filter files"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Filter files"
        />
      </div>
      <div className="overflow-hidden rounded-xl border">
        <ul className="divide-y">
          {filtered.slice(0, SHOW).map((file) => {
            const slash = file.path.lastIndexOf("/");
            return (
              <li key={file.path} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                <span className="min-w-0 truncate font-mono text-xs">
                  <span className="text-muted-foreground">{slash >= 0 ? file.path.slice(0, slash + 1) : ""}</span>
                  {file.path.slice(slash + 1)}
                </span>
                <span className="text-muted-foreground flex shrink-0 gap-4 text-xs">
                  {file.language ? <span className="hidden sm:inline">{file.language}</span> : null}
                  <span className="w-16 text-right tabular-nums">{formatSize(file.size_bytes)}</span>
                </span>
              </li>
            );
          })}
        </ul>
        {filtered.length === 0 ? <p className="text-muted-foreground p-4 text-sm">No files match.</p> : null}
      </div>
      <p className="text-muted-foreground text-xs">
        {filtered.length > SHOW ? `Showing ${SHOW} of ${filtered.length} files. Filter to narrow down.` : `${filtered.length} files`}
      </p>
    </div>
  );
}
