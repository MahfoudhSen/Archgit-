import type { OutputLine } from "@/lib/code-runner/languages";

export const MAX_SOURCE_BYTES = 256 * 1024;
export const MAX_STDIN_BYTES = 64 * 1024;

export function toPistonRequest(input: { language: string; fileName: string; source: string; stdin: string }) {
  return {
    language: input.language,
    version: "*",
    files: [{ name: input.fileName, content: input.source }],
    stdin: input.stdin,
    compile_timeout: 10_000,
    run_timeout: 5_000,
  };
}

type Stage = { stdout?: string; stderr?: string; code?: number | null; signal?: string | null };
export type PistonResponse = { compile?: Stage; run?: Stage; message?: string };

const toLines = (kind: OutputLine["kind"], text = ""): OutputLine[] =>
  text ? text.replace(/\n$/, "").split("\n").map((line) => ({ kind, text: line })) : [];

export function fromPistonResponse(body: PistonResponse): { ok: boolean; lines: OutputLine[] } {
  const compileFailed = Boolean(body.compile && body.compile.code !== 0);
  const lines = [...toLines("stderr", body.compile?.stderr), ...(compileFailed ? toLines("stdout", body.compile?.stdout) : [])];
  if (compileFailed) return { ok: false, lines };
  const run = body.run ?? {};
  lines.push(...toLines("stdout", run.stdout), ...toLines("stderr", run.stderr));
  if (run.signal) lines.push({ kind: "stderr", text: `Stopped: ${run.signal === "SIGKILL" ? "it ran too long or used too much memory" : run.signal}.` });
  return { ok: run.code === 0, lines };
}

/** Per-instance limit, so one user can't flood the compile server. */
export function createRateLimiter(limit: number, windowMs: number, now: () => number = Date.now) {
  const hits = new Map<string, number[]>();
  return (key: string) => {
    const cutoff = now() - windowMs;
    const recent = (hits.get(key) ?? []).filter((time) => time > cutoff);
    const allowed = recent.length < limit;
    if (allowed) recent.push(now());
    hits.set(key, recent);
    return allowed;
  };
}
