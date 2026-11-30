/**
 * Resolves import specifiers to files in the repository, or to the external
 * package they name. Supports relative imports, tsconfig/jsconfig path
 * aliases, Python packages, Go modules and JVM packages.
 */

export type Resolution = { kind: "internal"; paths: string[] } | { kind: "external"; name: string } | { kind: "none" };

const JS_RESOLVE_SUFFIXES = [
  "",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".vue",
  ".svelte",
  ".d.ts",
  "/index.ts",
  "/index.tsx",
  "/index.js",
  "/index.jsx",
];

const NODE_BUILTINS = new Set(
  "assert buffer child_process cluster crypto dgram dns events fs http http2 https net os path perf_hooks process querystring readline stream string_decoder timers tls tty url util v8 vm worker_threads zlib async_hooks".split(
    " ",
  ),
);

const PYTHON_STDLIB = new Set(
  "abc argparse asyncio base64 collections contextlib copy csv dataclasses datetime decimal enum functools glob hashlib hmac http io itertools json logging math os pathlib pickle random re secrets shutil signal socket sqlite3 string subprocess sys tempfile threading time traceback typing unittest urllib uuid warnings __future__".split(
    " ",
  ),
);

type AliasRule = { prefix: string; targets: string[] };

export type ResolverInput = {
  paths: string[];
  /** tsconfig.json / jsconfig.json contents by path. */
  tsconfigs: Map<string, string>;
  /** go.mod contents by path. */
  goMods: Map<string, string>;
  /** package.json contents by path, so imports of the repository's own packages ("@acme/ui") resolve. */
  packageJsons?: Map<string, string>;
};

function dirname(path: string): string {
  const index = path.lastIndexOf("/");
  return index === -1 ? "" : path.slice(0, index);
}

function join(...parts: string[]): string {
  const out: string[] = [];
  for (const segment of parts.join("/").split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") out.pop();
    else out.push(segment);
  }
  return out.join("/");
}

/** JSON with comments and trailing commas, as tsconfig allows. */
function parseLooseJson(text: string): Record<string, unknown> | null {
  try {
    const cleaned = text
      .replace(/("(?:[^"\\]|\\.)*")|\/\*[\s\S]*?\*\/|\/\/.*$/gm, (match, string) => string ?? "")
      .replace(/,(\s*[}\]])/g, "$1");
    const value = JSON.parse(cleaned);
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

function packageName(specifier: string): string {
  const parts = specifier.split("/");
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]!;
}

export function createResolver(input: ResolverInput) {
  const files = new Set(input.paths);

  // Index Python/JVM files by their dotted module suffix for fast lookup.
  const bySuffix = new Map<string, string[]>();
  for (const path of input.paths) {
    const match = path.match(/^(.*)\.(py|java|kt|scala)$/);
    if (!match) continue;
    const modulePath = match[1]!.replace(/\/__init__$/, "");
    const segments = modulePath.split("/");
    for (let i = 0; i < segments.length; i++) {
      const key = segments.slice(i).join(".");
      const list = bySuffix.get(key) ?? [];
      list.push(path);
      bySuffix.set(key, list);
    }
  }

  // tsconfig path aliases, per config directory.
  const aliasConfigs: { dir: string; rules: AliasRule[] }[] = [];
  for (const [path, text] of input.tsconfigs) {
    const json = parseLooseJson(text);
    const options = (json?.compilerOptions ?? {}) as { baseUrl?: string; paths?: Record<string, string[]> };
    const dir = dirname(path);
    const base = join(dir, options.baseUrl ?? ".");
    const rules: AliasRule[] = Object.entries(options.paths ?? {}).map(([key, targets]) => ({
      prefix: key.replace(/\*$/, ""),
      targets: (Array.isArray(targets) ? targets : []).map((target) => join(base, target.replace(/\*$/, ""))),
    }));
    aliasConfigs.push({ dir, rules });
  }
  aliasConfigs.sort((a, b) => b.dir.length - a.dir.length);

  const goModules: { dir: string; module: string }[] = [];
  for (const [path, text] of input.goMods) {
    const name = text.match(/^module\s+(\S+)/m)?.[1];
    if (name) goModules.push({ dir: dirname(path), module: name });
  }

  // The repository's own packages (a monorepo's workspaces), by name.
  const workspaces = new Map<string, { dir: string; entries: string[] }>();
  for (const [path, text] of input.packageJsons ?? []) {
    const json = parseLooseJson(text) as { name?: unknown; main?: unknown; module?: unknown; types?: unknown; source?: unknown } | null;
    if (!json || typeof json.name !== "string" || !json.name) continue;
    const dir = dirname(path);
    const entries = [json.source, json.module, json.main, json.types]
      .filter((entry): entry is string => typeof entry === "string")
      .map((entry) => join(dir, entry.replace(/\.d\.ts$/, "").replace(/\.(m|c)?js$/, "")));
    if (!workspaces.has(json.name)) workspaces.set(json.name, { dir, entries });
  }

  function resolveWorkspace(specifier: string): string | null {
    const name = packageName(specifier);
    const workspace = workspaces.get(name);
    if (!workspace) return null;
    const rest = specifier.slice(name.length).replace(/^\//, "");
    const { dir, entries } = workspace;
    if (!rest) {
      for (const entry of [...entries, join(dir, "src/index"), join(dir, "index")]) {
        const hit = tryJs(entry) ?? tryJs(entry.replace(/^(.*\/)?dist\//, "$1src/"));
        if (hit) return hit;
      }
      return null;
    }
    return tryJs(join(dir, "src", rest)) ?? tryJs(join(dir, rest)) ?? tryJs(join(dir, rest.replace(/^dist\//, "src/")));
  }

  function tryJs(base: string): string | null {
    for (const suffix of JS_RESOLVE_SUFFIXES) {
      const candidate = base + suffix;
      if (files.has(candidate)) return candidate;
    }
    // "./utils.js" written for ESM but the source is utils.ts
    const withoutExt = base.replace(/\.(m|c)?js$/, "");
    if (withoutExt !== base) return tryJs(withoutExt);
    return null;
  }

  function resolveJs(from: string, specifier: string): Resolution {
    if (specifier.startsWith(".")) {
      const hit = tryJs(join(dirname(from), specifier));
      return hit ? { kind: "internal", paths: [hit] } : { kind: "none" };
    }
    if (specifier.startsWith("/")) {
      const hit = tryJs(join(specifier));
      return hit ? { kind: "internal", paths: [hit] } : { kind: "none" };
    }
    // Every tsconfig that covers the file, nearest first: a folder often has
    // several (tsconfig.json, tsconfig.build.json) and only one sets the paths.
    const configs = aliasConfigs.filter(({ dir }) => !dir || from === dir || from.startsWith(`${dir}/`));
    for (const rule of configs.flatMap((config) => config.rules)) {
      if (!rule.prefix || !specifier.startsWith(rule.prefix)) continue;
      const rest = specifier.slice(rule.prefix.length);
      for (const target of rule.targets) {
        const hit = tryJs(join(target, rest));
        if (hit) return { kind: "internal", paths: [hit] };
      }
    }
    // Common aliases even without a tsconfig ("@/x" or "~/x" -> src/x).
    // Tried from the file's own app up to the top (frontend/src/x, then src/x).
    const alias = specifier.match(/^[@~]\/(.*)$/);
    if (alias) {
      for (let dir = dirname(from); ; dir = dirname(dir)) {
        const hit = tryJs(join(dir, "src", alias[1]!)) ?? (dir ? null : tryJs(join(alias[1]!)));
        if (hit) return { kind: "internal", paths: [hit] };
        if (!dir) break;
      }
      return { kind: "none" };
    }
    const own = resolveWorkspace(specifier);
    if (own) return { kind: "internal", paths: [own] };
    const name = packageName(specifier.replace(/^node:/, ""));
    if (specifier.startsWith("node:") || NODE_BUILTINS.has(name)) return { kind: "none" };
    return { kind: "external", name };
  }

  function resolvePython(from: string, specifier: string): Resolution {
    const leading = specifier.match(/^\.+/)?.[0].length ?? 0;
    if (leading > 0) {
      let dir = dirname(from);
      for (let i = 1; i < leading; i++) dir = dirname(dir);
      const rest = specifier.slice(leading).replace(/\./g, "/");
      const base = join(dir, rest);
      for (const candidate of [`${base}.py`, `${base}/__init__.py`]) {
        if (files.has(candidate)) return { kind: "internal", paths: [candidate] };
      }
      return { kind: "none" };
    }
    // Longest module prefix that matches a file: "app.models.user" -> app/models/user.py
    const parts = specifier.split(".");
    for (let i = parts.length; i > 0; i--) {
      const hits = bySuffix.get(parts.slice(0, i).join("."))?.filter((p) => p.endsWith(".py"));
      if (hits?.length) {
        // Prefer the candidate closest to the importing file.
        const fromDir = dirname(from);
        const best = hits.sort((a, b) => sharedPrefix(b, fromDir) - sharedPrefix(a, fromDir))[0]!;
        return { kind: "internal", paths: [best] };
      }
    }
    const top = parts[0]!;
    return PYTHON_STDLIB.has(top) ? { kind: "none" } : { kind: "external", name: top.toLowerCase() };
  }

  function resolveGo(specifier: string): Resolution {
    for (const { dir, module } of goModules) {
      if (specifier === module || specifier.startsWith(`${module}/`)) {
        const pkgDir = join(dir, specifier.slice(module.length));
        const paths = input.paths.filter(
          (p) => dirname(p) === pkgDir && p.endsWith(".go") && !p.endsWith("_test.go"),
        );
        return paths.length ? { kind: "internal", paths } : { kind: "none" };
      }
    }
    if (!specifier.includes(".")) return { kind: "none" }; // standard library
    return { kind: "external", name: specifier.split("/").slice(0, 3).join("/") };
  }

  function resolveJvm(specifier: string): Resolution {
    const hits = bySuffix.get(specifier)?.filter((p) => !p.endsWith(".py"));
    if (hits?.length) return { kind: "internal", paths: [hits[0]!] };
    if (/^(java|javax|kotlin|scala)\./.test(specifier)) return { kind: "none" };
    return { kind: "external", name: specifier.split(".").slice(0, 3).join(".") };
  }

  return function resolve(from: string, specifier: string): Resolution {
    if (from.endsWith(".py")) return resolvePython(from, specifier);
    if (from.endsWith(".go")) return resolveGo(specifier);
    if (/\.(java|kt|kts|scala)$/.test(from)) return resolveJvm(specifier);
    return resolveJs(from, specifier);
  };
}

function sharedPrefix(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}
