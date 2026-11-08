"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Play, Square } from "lucide-react";

import { requestAnalysis, requestCompile } from "@/lib/code-analysis/client";
import { isAnalyzable, type Analysis, type Range } from "@/lib/code-analysis/types";
import { localImports } from "@/lib/code-runner/compile";
import { runTargetFor, type OutputLine } from "@/lib/code-runner/languages";
import { runInSandbox, type SandboxRun } from "@/lib/code-runner/sandbox";
import { cn } from "@/lib/utils";
import { pathAt } from "./ast-tree";
import { CodeEditor, type EditorHandle } from "./code-editor";
import { Explorer } from "./explorer";
import { RunPanel } from "./run-panel";
import { Tabs } from "./tabs";
import { VisualPanel } from "./visual-panel";

const PARSE_DELAY_MS = 60;

const SCRATCH_PATH = "scratch.ts";
const SCRATCH = `// This project has no repository connected, so here is a scratch file.
// Write some code and watch the panel on the right follow your cursor.
export function classify(score: number): string {
  if (score >= 90) {
    return "high";
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    if (score + attempt > 50) {
      return "medium";
    }
  }
  return "low";
}
`;

type Saved = { drafts: Record<string, string>; tabs: string[]; active: string | null };
type Pane = "files" | "code" | "visual";

function loadSaved(key: string, repoFiles: string[]): Saved {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const saved = JSON.parse(raw) as Saved;
      const known = (path: string) => saved.drafts[path] !== undefined || repoFiles.includes(path);
      const tabs = saved.tabs.filter(known);
      return { drafts: saved.drafts, tabs, active: saved.active && known(saved.active) ? saved.active : (tabs[0] ?? null) };
    }
  } catch {
    // Storage can be blocked or hold old data. Start clean.
  }
  if (repoFiles.length === 0) return { drafts: { [SCRATCH_PATH]: SCRATCH }, tabs: [SCRATCH_PATH], active: SCRATCH_PATH };
  return { drafts: {}, tabs: [], active: null };
}

type WorkspaceProps = { projectId: string; repoFiles: string[]; serverRunner: boolean };

export function EditorWorkspace({ projectId, repoFiles, serverRunner }: WorkspaceProps) {
  const storageKey = `vilopran/editor/${projectId}`;
  const [{ drafts, tabs, active }, setSaved] = useState(() => loadSaved(storageKey, repoFiles));
  const [originals, setOriginals] = useState<Record<string, string>>({});
  const [loadErrors, setLoadErrors] = useState<Record<string, string>>({});
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [cursor, setCursor] = useState({ offset: 0, line: 1, column: 1 });
  const [pane, setPane] = useState<Pane>("code");
  const editor = useRef<EditorHandle>(null);
  const requested = useRef(new Set<string>());

  const repoSet = useMemo(() => new Set(repoFiles), [repoFiles]);
  const files = useMemo(() => ({ ...originals, ...drafts }), [originals, drafts]);
  const paths = useMemo(() => [...new Set([...repoFiles, ...Object.keys(drafts)])], [repoFiles, drafts]);
  const modified = useMemo(() => new Set(Object.keys(drafts)), [drafts]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(storageKey, JSON.stringify({ drafts, tabs, active }));
      } catch {
        // Blocked or full storage only costs persistence; the session keeps working.
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [storageKey, drafts, tabs, active]);

  // A file's text is fetched from GitHub the first time it opens.
  const readFile = useCallback(
    async (path: string) => {
      const response = await fetch(`/api/projects/${projectId}/file?path=${encodeURIComponent(path)}`);
      const body = (await response.json()) as { text?: string; error?: string };
      if (!response.ok || body.text === undefined) throw new Error(body.error ?? "Couldn't load this file.");
      return body.text;
    },
    [projectId],
  );

  const fetchFile = useCallback(
    async (path: string) => {
      if (requested.current.has(path)) return;
      requested.current.add(path);
      try {
        const text = await readFile(path);
        setOriginals((current) => ({ ...current, [path]: text }));
      } catch (error) {
        setLoadErrors((current) => ({ ...current, [path]: error instanceof Error ? error.message : "Couldn't load this file." }));
      }
    },
    [readFile],
  );

  const retryFile = useCallback(
    (path: string) => {
      requested.current.delete(path);
      setLoadErrors((current) => {
        const next = { ...current };
        delete next[path];
        return next;
      });
      void fetchFile(path);
    },
    [fetchFile],
  );

  useEffect(() => {
    // Edited files also need their original, to tell when edits are undone.
    for (const path of new Set([...tabs, ...Object.keys(drafts)])) {
      if (repoSet.has(path)) void fetchFile(path);
    }
  }, [tabs, drafts, repoSet, fetchFile]);

  const open = useCallback((path: string) => {
    setSaved((s) => ({ ...s, active: path, tabs: s.tabs.includes(path) ? s.tabs : [...s.tabs, path] }));
    setPane("code");
  }, []);

  const closeTab = useCallback((path: string) => {
    setSaved((s) => {
      const index = s.tabs.indexOf(path);
      const nextTabs = s.tabs.filter((tab) => tab !== path);
      return { ...s, tabs: nextTabs, active: s.active === path ? (nextTabs[Math.min(index, nextTabs.length - 1)] ?? null) : s.active };
    });
  }, []);

  const originalsRef = useRef(originals);
  useEffect(() => {
    originalsRef.current = originals;
  }, [originals]);

  const change = useCallback((path: string, value: string) => {
    setSaved((s) => {
      const original = originalsRef.current[path];
      if ((s.drafts[path] ?? original) === value) return s;
      const nextDrafts = { ...s.drafts };
      if (original === value) delete nextDrafts[path];
      else nextDrafts[path] = value;
      return { ...s, drafts: nextDrafts };
    });
  }, []);

  const create = useCallback((path: string) => {
    setSaved((s) => ({ drafts: { ...s.drafts, [path]: "" }, tabs: [...s.tabs, path], active: path }));
    setPane("code");
  }, []);

  const discard = useCallback(
    (path: string) => {
      setSaved((s) => {
        const nextDrafts = { ...s.drafts };
        delete nextDrafts[path];
        if (repoSet.has(path)) return { ...s, drafts: nextDrafts };
        const nextTabs = s.tabs.filter((tab) => tab !== path);
        return { drafts: nextDrafts, tabs: nextTabs, active: s.active === path ? (nextTabs[0] ?? null) : s.active };
      });
    },
    [repoSet],
  );

  const code = active ? files[active] : undefined;

  const [output, setOutput] = useState<OutputLine[] | null>(null);
  const [runStatus, setRunStatus] = useState("");
  const [running, setRunning] = useState(false);
  const [stdin, setStdin] = useState("");
  const activeRun = useRef<SandboxRun | null>(null);
  const runToken = useRef(0);
  const target = active ? runTargetFor(active) : null;
  const canRun = code !== undefined && target !== null;

  const stop = useCallback(() => {
    runToken.current++;
    activeRun.current?.stop();
    activeRun.current = null;
    setRunning(false);
    setRunStatus("Stopped");
  }, []);

  useEffect(() => () => activeRun.current?.stop(), []);

  const run = useCallback(async () => {
    if (!active || code === undefined || !target) return;
    const token = ++runToken.current;
    activeRun.current?.stop();
    const started = performance.now();
    const seconds = () => ((performance.now() - started) / 1000).toFixed(1);
    const add = (line: OutputLine) => {
      if (token === runToken.current) setOutput((lines) => [...(lines ?? []), line]);
    };
    setOutput([]);
    setRunning(true);
    setRunStatus(`Compiling and running ${target.label}`);
    const end = (status: string) => {
      if (token !== runToken.current) return;
      setRunning(false);
      setRunStatus(status);
    };

    try {
      if (target.where === "server") {
        if (!serverRunner) {
          add({ kind: "stderr", text: `Running ${target.label} needs the compile server, which isn't set up on this site.` });
          add({ kind: "info", text: "JavaScript, TypeScript and Python files run without it." });
          end("Not run");
          return;
        }
        const response = await fetch("/api/run", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language: target.language, fileName: active.split("/").pop(), source: code, stdin }),
        });
        const body = (await response.json()) as { ok?: boolean; lines?: OutputLine[]; error?: string };
        if (!response.ok) throw new Error(body.error ?? "Couldn't run this file.");
        body.lines?.forEach(add);
        end(body.ok ? `Finished in ${seconds()}s` : "Failed");
        return;
      }

      let result;
      if (target.engine === "python") {
        activeRun.current = runInSandbox({ engine: "python", source: code, stdin }, add);
        result = await activeRun.current.finished;
      } else {
        // Repository files load only when opened, so fetch whatever this file imports.
        const known = new Set(paths);
        const workspace: Record<string, string> = { ...files };
        const visited = new Set<string>();
        const queue = [active];
        let compiled = await requestCompile(workspace);
        while (queue.length) {
          const path = queue.shift()!;
          if (visited.has(path)) continue;
          visited.add(path);
          if (workspace[path] === undefined) {
            workspace[path] = await readFile(path);
            const loadedPath = path;
            const text = workspace[path];
            setOriginals((current) => ({ ...current, [loadedPath]: text }));
            compiled = await requestCompile(workspace);
          }
          queue.push(...localImports(path, compiled.modules[path] ?? "", known));
        }
        if (token !== runToken.current) return;
        // Only the file being run has to compile; a broken file nearby shouldn't block it.
        const own = compiled.errors.filter((error) => error.startsWith(`${active}:`));
        if (own.length) {
          own.forEach((text) => add({ kind: "stderr", text }));
          end("Didn't compile");
          return;
        }
        activeRun.current = runInSandbox({ engine: "javascript", modules: compiled.modules, entry: active }, add);
        result = await activeRun.current.finished;
      }
      activeRun.current = null;
      if (result === "timeout") add({ kind: "stderr", text: "Stopped because it ran too long. Check for an infinite loop." });
      if (result !== "stopped") end(result === "ok" ? `Finished in ${seconds()}s` : "Failed");
    } catch (error) {
      add({ kind: "stderr", text: error instanceof Error ? error.message : "Couldn't run this file." });
      end("Failed");
    }
  }, [active, code, target, serverRunner, stdin, files, paths, readFile]);

  const runLatest = useRef(run);
  useEffect(() => {
    runLatest.current = run;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        void runLatest.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  const analyzable = active !== null && isAnalyzable(active);

  useEffect(() => {
    if (!active || !analyzable || code === undefined) return;
    let stale = false;
    const timer = window.setTimeout(() => {
      void requestAnalysis(active, code).then((result) => {
        if (!stale) setAnalysis(result);
      });
    }, PARSE_DELAY_MS);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [active, code, analyzable]);

  const onCursor = useCallback((offset: number, line: number, column: number) => setCursor({ offset, line, column }), []);
  const select = useCallback((range: Range) => editor.current?.select(range), []);
  const jump = useCallback((offset: number) => editor.current?.jump(offset), []);
  const hover = useCallback((range: Range | null) => editor.current?.highlight(range), []);

  // Only trust an analysis that belongs to the file on screen.
  const current = analysis?.path === active && analyzable ? analysis : null;
  const breadcrumb = useMemo(
    () => (current ? pathAt(current.ast, cursor.offset).slice(-3).map((node) => node.kind) : []),
    [current, cursor.offset],
  );
  const loadError = active ? loadErrors[active] : undefined;
  const paneClass = (name: Pane) => (pane === name ? "flex" : "hidden lg:flex");

  return (
    <div className="flex h-[calc(100svh-13rem)] min-h-[32rem] flex-col overflow-hidden rounded-xl border">
      <main className="flex min-h-0 flex-1">
        <div className={cn(paneClass("files"), "bg-card min-h-0 w-full flex-col lg:w-56 lg:shrink-0 lg:border-r")}>
          <Explorer repoFiles={repoSet} paths={paths} modified={modified} active={active} onOpen={open} onCreate={create} onDiscard={discard} />
        </div>

        <div className={cn(paneClass("code"), "min-w-0 flex-1 flex-col")}>
          <div className="bg-card flex h-10 shrink-0 items-stretch">
            <div className="min-w-0 flex-1">
              <Tabs tabs={tabs} active={active ?? ""} onOpen={open} onClose={closeTab} />
            </div>
            {canRun ? (
              <div className="flex shrink-0 items-center px-2">
                <button
                  type="button"
                  title={running ? "Stop" : `Run ${target.label} (Ctrl+Enter)`}
                  data-testid="run"
                  onClick={() => (running ? stop() : void run())}
                  className="bg-primary text-primary-foreground flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium hover:opacity-90"
                >
                  {running ? <Square className="size-3" /> : <Play className="size-3" />}
                  {running ? "Stop" : "Run"}
                </button>
              </div>
            ) : null}
          </div>
          <div className="relative min-h-0 flex-1">
            <CodeEditor ref={editor} files={files} active={active} onChange={change} onCursor={onCursor} />
            {!active || code === undefined ? (
              <div className="bg-background absolute inset-0 grid place-items-center p-8 text-center text-sm">
                {!active ? (
                  <p className="text-muted-foreground max-w-[34ch]">Choose a file to read it here. The panel on the right follows your cursor.</p>
                ) : loadError ? (
                  <div className="max-w-[40ch] space-y-3">
                    <p>{loadError}</p>
                    <button
                      type="button"
                      className="border-input hover:bg-accent rounded-md border px-3 py-1.5 font-medium"
                      onClick={() => retryFile(active)}
                    >
                      Try again
                    </button>
                  </div>
                ) : (
                  <p className="text-muted-foreground">Loading {active}</p>
                )}
              </div>
            ) : null}
          </div>
          {output ? (
            <RunPanel
              lines={output}
              status={runStatus}
              stdin={stdin}
              showStdin={!target || target.where === "server" || target.engine === "python"}
              onStdin={setStdin}
              onClose={() => setOutput(null)}
            />
          ) : null}
        </div>

        <div className={cn(paneClass("visual"), "min-h-0 w-full flex-col lg:w-[42%] lg:shrink-0 lg:border-l")}>
          {current ? (
            <VisualPanel analysis={current} offset={cursor.offset} onSelect={select} onJump={jump} onHover={hover} />
          ) : (
            <div className="bg-background text-muted-foreground flex h-full items-center justify-center p-8 text-center text-sm">
              <p className="max-w-[36ch]">
                {active && code !== undefined && !analyzable
                  ? "Control flow and syntax trees work on JavaScript and TypeScript files. This file is still editable."
                  : "Open a JavaScript or TypeScript file to see its control flow and syntax tree."}
              </p>
            </div>
          )}
        </div>
      </main>

      <footer className="bg-card text-muted-foreground flex h-7 shrink-0 items-center gap-4 overflow-hidden border-t px-3 text-xs" data-testid="status">
        <span className="hidden shrink-0 sm:block">Edits stay in this browser and don&apos;t change GitHub.</span>
        <span className="shrink-0 tabular-nums">Ln {cursor.line}, Col {cursor.column}</span>
        {current ? (
          <>
            <span className="hidden min-w-0 truncate font-mono xl:block" data-testid="breadcrumb">{breadcrumb.join(" › ")}</span>
            <span className="ml-auto hidden shrink-0 tabular-nums sm:block" data-testid="nodes">{current.nodeCount.toLocaleString()} nodes</span>
            <span className={cn("hidden shrink-0 sm:block", current.problems.length ? "text-destructive" : "text-success")}>
              {current.problems.length ? `${current.problems.length} syntax ${current.problems.length === 1 ? "error" : "errors"}` : "No syntax errors"}
            </span>
          </>
        ) : null}
      </footer>

      <nav className="bg-card grid h-10 shrink-0 grid-cols-3 border-t lg:hidden" aria-label="Editor panels">
        {(["files", "code", "visual"] as const).map((name) => (
          <button
            key={name}
            type="button"
            aria-current={pane === name ? "page" : undefined}
            className={cn("text-sm", pane === name ? "text-primary font-medium" : "text-muted-foreground")}
            onClick={() => setPane(name)}
          >
            {name === "files" ? "Files" : name === "code" ? "Code" : "Visualize"}
          </button>
        ))}
      </nav>
    </div>
  );
}
