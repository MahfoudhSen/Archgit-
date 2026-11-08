import type { CompileResult } from "@/lib/code-runner/compile";
import type { Analysis } from "./types";

// Parsing runs in a worker so typing never waits on the tree or the graphs.
let worker: Worker | null = null;
let nextId = 1;
const waiting = new Map<number, (result: never) => void>();
const latest = new Map<string, { code: string; result: Promise<Analysis> }>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("./analyze.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<{ id: number; result: never }>) => {
      waiting.get(event.data.id)?.(event.data.result);
      waiting.delete(event.data.id);
    };
  }
  return worker;
}

/** The panels and the highlighter ask for the same text, so each version is parsed once. */
export function requestAnalysis(path: string, code: string): Promise<Analysis> {
  const cached = latest.get(path);
  if (cached?.code === code) return cached.result;
  const id = nextId++;
  const result = new Promise<Analysis>((resolve) => waiting.set(id, resolve as (result: never) => void));
  getWorker().postMessage({ id, type: "analyze", path, code });
  latest.set(path, { code, result });
  return result;
}

/** Turns the workspace's JavaScript and TypeScript into runnable modules. */
export function requestCompile(files: Record<string, string>): Promise<CompileResult> {
  const id = nextId++;
  const result = new Promise<CompileResult>((resolve) => waiting.set(id, resolve as (result: never) => void));
  getWorker().postMessage({ id, type: "compile", files });
  return result;
}
