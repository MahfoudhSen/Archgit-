"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { Lock, Search } from "lucide-react";

import type { RepoOption } from "@/app/api/github/repos/route";
import type { FormState } from "@/app/(app)/projects/actions";
import { FormMessage, SubmitButton } from "@/components/auth/form-parts";
import { GitHubProblem, needsReconnect } from "@/components/project/github-problem";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type Load<T> = { status: "loading" } | { status: "error"; error: string } | { status: "ready"; data: T };

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? "Something went wrong. Try again.");
  return body as T;
}

/** Repository + branch picker that submits to a server action (create a project, or link one). */
export function RepoPicker({
  action,
  projectId,
  submitLabel,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  projectId?: string;
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, {} as FormState);
  const [repos, setRepos] = useState<Load<RepoOption[]>>({ status: "loading" });
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<RepoOption | null>(null);
  const [branches, setBranches] = useState<Load<string[]> | null>(null);
  const [branch, setBranch] = useState("");
  const reconnectTo = projectId ? `/projects/${projectId}` : "/projects/new";

  useEffect(() => {
    let cancelled = false;
    getJson<{ repos: RepoOption[] }>("/api/github/repos")
      .then(({ repos }) => !cancelled && setRepos({ status: "ready", data: repos }))
      .catch((error: Error) => !cancelled && setRepos({ status: "error", error: error.message }));
    return () => {
      cancelled = true;
    };
  }, []);

  function choose(repo: RepoOption) {
    setSelected(repo);
    setBranch(repo.defaultBranch);
    setBranches({ status: "loading" });
    getJson<{ branches: string[] }>(`/api/github/branches?repo=${encodeURIComponent(repo.fullName)}`)
      .then(({ branches }) => setBranches({ status: "ready", data: branches }))
      .catch((error: Error) => setBranches({ status: "error", error: error.message }));
  }

  const filtered = useMemo(() => {
    if (repos.status !== "ready") return [];
    const q = query.trim().toLowerCase();
    return repos.data.filter((repo) => !q || repo.fullName.toLowerCase().includes(q)).slice(0, 50);
  }, [repos, query]);

  return (
    <form action={formAction} className="grid gap-4">
      {projectId ? <input type="hidden" name="projectId" value={projectId} /> : null}
      <input type="hidden" name="repo" value={selected?.fullName ?? ""} />
      {needsReconnect(state.error) ? (
        <GitHubProblem message={state.error!} next={reconnectTo} />
      ) : (
        <FormMessage error={state.error ?? state.fieldErrors?.repo} />
      )}

      <div className="grid gap-2">
        <Label htmlFor="repo-search">Repository</Label>
        <div className="relative">
          <Search className="text-muted-foreground absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            id="repo-search"
            className="pl-9"
            placeholder="Search your repositories"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            disabled={repos.status !== "ready"}
          />
        </div>
        <div className="max-h-64 overflow-y-auto rounded-md border" role="listbox" aria-label="Repositories">
          {repos.status === "loading" ? (
            <div className="space-y-2 p-3">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-9" />
              ))}
            </div>
          ) : repos.status === "error" ? (
            <GitHubProblem message={repos.error} next={reconnectTo} className="p-3" />
          ) : filtered.length === 0 ? (
            <p className="text-muted-foreground p-3 text-sm">No repositories match.</p>
          ) : (
            filtered.map((repo) => (
              <button
                key={repo.fullName}
                type="button"
                role="option"
                aria-selected={selected?.fullName === repo.fullName}
                onClick={() => choose(repo)}
                className={cn(
                  "hover:bg-accent flex w-full items-center justify-between gap-3 border-b px-3 py-2 text-left text-sm last:border-b-0",
                  selected?.fullName === repo.fullName && "bg-accent",
                )}
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-1.5 truncate font-medium">
                    {repo.private ? <Lock className="text-muted-foreground size-3" aria-label="Private" /> : null}
                    {repo.fullName}
                  </span>
                  {repo.description ? (
                    <span className="text-muted-foreground block truncate text-xs">{repo.description}</span>
                  ) : null}
                </span>
                {repo.language ? <span className="text-muted-foreground shrink-0 text-xs">{repo.language}</span> : null}
              </button>
            ))
          )}
        </div>
      </div>

      {selected ? (
        <div className="grid gap-2">
          <Label htmlFor="branch">Branch</Label>
          {branches?.status === "ready" ? (
            <select
              id="branch"
              name="branch"
              value={branch}
              onChange={(event) => setBranch(event.target.value)}
              className="border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 h-9 rounded-md border bg-transparent px-3 text-sm outline-none focus-visible:ring-[3px]"
            >
              {branches.data.map((name) => (
                <option key={name} value={name}>
                  {name}
                  {name === selected.defaultBranch ? " (default)" : ""}
                </option>
              ))}
            </select>
          ) : branches?.status === "error" ? (
            <GitHubProblem message={branches.error} next={reconnectTo} />
          ) : (
            <Skeleton className="h-9" />
          )}
          {state.fieldErrors?.branch ? <p className="text-destructive text-xs">{state.fieldErrors.branch}</p> : null}
        </div>
      ) : null}

      <p className="text-muted-foreground text-xs">
        ArchGit reads the repository to map it. It skips secrets like <code>.env</code> files and keys, and never
        changes your code without your review.
      </p>
      <div className="sm:w-56">
        {selected && branches?.status === "ready" ? (
          <SubmitButton pendingLabel="Connecting">{submitLabel}</SubmitButton>
        ) : (
          <SubmitButtonDisabled label={submitLabel} />
        )}
      </div>
    </form>
  );
}

function SubmitButtonDisabled({ label }: { label: string }) {
  return (
    <button
      type="button"
      disabled
      className="bg-primary text-primary-foreground inline-flex h-9 w-full items-center justify-center rounded-md px-4 text-sm font-medium opacity-50"
    >
      {label}
    </button>
  );
}
