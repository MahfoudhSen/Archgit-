"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";

const KEY = "archgit/guest-codebases";
const MAX = 12;
const NONE = "[]";
const listeners = new Set<() => void>();

function read(): string {
  try {
    return localStorage.getItem(KEY) ?? NONE;
  } catch {
    return NONE;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Records a visit in this browser, the only history a guest has. */
export function RememberCodebase({ repo }: { repo: string }) {
  useEffect(() => {
    try {
      const list = (JSON.parse(read()) as string[]).filter((item) => item !== repo);
      localStorage.setItem(KEY, JSON.stringify([repo, ...list].slice(0, MAX)));
      listeners.forEach((listener) => listener());
    } catch {
      // Blocked storage only costs the history.
    }
  }, [repo]);
  return null;
}

export function RecentCodebases() {
  const raw = useSyncExternalStore(subscribe, read, () => NONE);
  let repos: string[] = [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) repos = parsed.filter((item): item is string => typeof item === "string" && /^[\w.-]+\/[\w.-]+$/.test(item));
  } catch {
    // Old or damaged data: show nothing.
  }
  if (!repos.length) return null;
  return (
    <section aria-labelledby="recent-codebases" className="space-y-2">
      <h2 id="recent-codebases" className="text-sm font-medium">
        Your other codebases
      </h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {repos.map((repo) => (
          <li key={repo}>
            <Link href={`/explore/${repo}`} className="bg-card hover:bg-accent/50 block truncate rounded-lg border px-3 py-2 font-mono text-xs">
              {repo}
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-xs">Saved only in this browser.</p>
    </section>
  );
}
