import type { OutputLine } from "./languages";

export const RUN_TIMEOUT_MS = 10_000;
/** Python's first run downloads its runtime, so it gets longer. */
export const PYTHON_TIMEOUT_MS = 60_000;
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v0.26.4/full/";

/*
 * Code runs in a Worker inside a sandboxed iframe. The iframe has no origin, so
 * the code can't use the user's session, and the CSP blocks network requests
 * apart from fetching Python's runtime. Removing the iframe stops any code,
 * including an infinite loop.
 */
const WORKER_SOURCE = `
const post = (kind, text) => postMessage({ type: "line", kind, text });
const show = (value) => {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.stack || String(value);
  try { const json = JSON.stringify(value); return json === undefined ? String(value) : json; } catch { return String(value); }
};
const print = (kind) => (...args) => post(kind, args.map(show).join(" "));
self.console = { log: print("stdout"), info: print("stdout"), debug: print("stdout"), warn: print("stderr"), error: print("stderr") };

let timers = 0;
const nativeSetTimeout = self.setTimeout.bind(self);
self.setTimeout = (fn, ms, ...rest) => { timers++; return nativeSetTimeout(() => { timers--; fn(...rest); }, ms); };

function resolve(from, specifier, known) {
  if (!specifier.startsWith(".")) return null;
  const parts = from.split("/").slice(0, -1);
  for (const part of specifier.split("/")) { if (part === "..") parts.pop(); else if (part !== ".") parts.push(part); }
  const base = parts.join("/");
  const options = [base, base.replace(/\\.m?js$/, ".ts")];
  for (const ext of ["ts", "tsx", "js", "jsx", "mjs", "cjs"]) options.push(base + "." + ext, base + "/index." + ext);
  return options.find((option) => option in known) ?? null;
}

async function runJavaScript({ modules, entry }) {
  const loaded = {};
  const AsyncFunction = (async () => {}).constructor;
  const load = (path) => {
    if (loaded[path]) return loaded[path].exports;
    const module = { exports: {} };
    loaded[path] = module;
    const require = (specifier) => {
      const target = resolve(path, specifier, modules);
      if (!target) throw new Error('Can\\'t import "' + specifier + '". Only files in this project can be imported when running here.');
      return load(target);
    };
    module.done = new AsyncFunction("module", "exports", "require", modules[path] + "\\n//# sourceURL=" + path)(module, module.exports, require);
    pending.push(module.done);
    return module.exports;
  };
  const pending = [];
  load(entry);
  while (pending.length) await pending.shift();
  while (timers > 0) await new Promise((done) => nativeSetTimeout(done, 25));
}

async function runPython({ source, stdin, indexURL }) {
  post("info", "Loading Python. The first run can take a while.");
  importScripts(indexURL + "pyodide.js");
  const lines = (stdin || "").split("\\n");
  const pyodide = await loadPyodide({ indexURL, stdout: print("stdout"), stderr: print("stderr") });
  pyodide.setStdin({ stdin: () => (lines.length ? lines.shift() : undefined) });
  await pyodide.runPythonAsync(source);
}

onmessage = async (event) => {
  try {
    await (event.data.engine === "python" ? runPython(event.data) : runJavaScript(event.data));
    postMessage({ type: "done", ok: true });
  } catch (error) {
    post("stderr", show(error));
    postMessage({ type: "done", ok: false });
  }
};
addEventListener("unhandledrejection", (event) => { post("stderr", show(event.reason)); });
`;

const FRAME_SOURCE = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net; worker-src blob:; connect-src https://cdn.jsdelivr.net"><script>
const worker = new Worker(URL.createObjectURL(new Blob([${JSON.stringify(WORKER_SOURCE).replace(/</g, "\\u003c")}], { type: "text/javascript" })));
worker.onmessage = (event) => parent.postMessage(event.data, "*");
worker.onerror = (event) => { parent.postMessage({ type: "line", kind: "stderr", text: event.message }, "*"); parent.postMessage({ type: "done", ok: false }, "*"); };
addEventListener("message", (event) => worker.postMessage(event.data));
parent.postMessage({ type: "ready" }, "*");
</script>`;

export type SandboxJob =
  | { engine: "javascript"; modules: Record<string, string>; entry: string }
  | { engine: "python"; source: string; stdin: string };

export type SandboxRun = { stop(): void; finished: Promise<"ok" | "failed" | "timeout" | "stopped"> };

export function runInSandbox(job: SandboxJob, onLine: (line: OutputLine) => void): SandboxRun {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("aria-hidden", "true");
  frame.style.display = "none";
  frame.srcdoc = FRAME_SOURCE;

  let settle: (result: "ok" | "failed" | "timeout" | "stopped") => void = () => {};
  const finished = new Promise<"ok" | "failed" | "timeout" | "stopped">((resolve) => {
    settle = resolve;
  });
  let ended = false;
  const finish = (result: "ok" | "failed" | "timeout" | "stopped") => {
    if (ended) return;
    ended = true;
    window.removeEventListener("message", onMessage);
    window.clearTimeout(timer);
    frame.remove();
    settle(result);
  };
  const onMessage = (event: MessageEvent) => {
    // A sandboxed frame has a null origin, so only its window identity can vouch for it.
    if (event.source !== frame.contentWindow) return;
    const data = event.data as { type: string; kind?: OutputLine["kind"]; text?: string; ok?: boolean };
    if (data.type === "ready") {
      frame.contentWindow?.postMessage(job.engine === "python" ? { ...job, indexURL: PYODIDE } : job, "*");
    } else if (data.type === "line") {
      onLine({ kind: data.kind ?? "stdout", text: String(data.text) });
    } else if (data.type === "done") {
      finish(data.ok ? "ok" : "failed");
    }
  };
  const timer = window.setTimeout(() => finish("timeout"), job.engine === "python" ? PYTHON_TIMEOUT_MS : RUN_TIMEOUT_MS);
  window.addEventListener("message", onMessage);
  document.body.append(frame);
  return { stop: () => finish("stopped"), finished };
}
