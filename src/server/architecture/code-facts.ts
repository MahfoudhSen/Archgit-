/**
 * Small facts read straight from source, so a map can say what each part
 * actually does without AI: which names one file takes from another, what a
 * file exports, the endpoints it serves, and the comment it opens with.
 * Regex based like imports.ts: fast, deterministic and good enough to label
 * a map. Nothing here guesses; if a pattern isn't found, nothing is reported.
 */

const JS = /\.(m|c)?(j|t)sx?$|\.(vue|svelte|astro)$/;
const PY = /\.py$/;
const GO = /\.go$/;
const JVM = /\.(java|kt|kts|scala)$/;

const unique = (values: Iterable<string>) => [...new Set(values)];
const clean = (name: string) => name.trim().split(/\s+as\s+/)[0]!.trim();

/** Names taken from each module: `import { a, b } from "x"` -> x: [a, b]. */
export function importedNames(path: string, text: string): Map<string, string[]> {
  const names = new Map<string, string[]>();
  const add = (specifier: string, list: string[]) => {
    const kept = list.map(clean).filter((n) => /^[A-Za-z_$][\w$]*$/.test(n) && n !== "default");
    if (kept.length) names.set(specifier, unique([...(names.get(specifier) ?? []), ...kept]));
  };
  if (JS.test(path)) {
    // Type-only imports describe shapes, not what the code does, so they're left out.
    for (const m of text.matchAll(/\bimport\s+(type\s+)?([\w$]+)?\s*,?\s*(?:\{([^}]*)\})?\s*from\s+["']([^"'\n]+)["']/g)) {
      if (m[1]) continue;
      const named = (m[3] ? m[3].split(",") : []).filter((n) => !/^\s*type\s/.test(n));
      add(m[4]!, [...(m[2] ? [m[2]] : []), ...named]);
    }
  } else if (PY.test(path)) {
    for (const m of text.matchAll(/^[ \t]*from[ \t]+(\.*[\w.]*)[ \t]+import[ \t]+(\([^)]*\)|[\w, \t]+)/gm)) {
      const list = m[2]!.replace(/[()]/g, "").split(",");
      // "from . import views" names modules, already shown by the arrow itself.
      if (!/^\.+$/.test(m[1]!)) add(m[1]!, list);
    }
  }
  return names;
}

/** Public names a file defines. */
export function exportedNames(path: string, text: string): string[] {
  const found: string[] = [];
  const collect = (pattern: RegExp, group = 1) => {
    for (const m of text.matchAll(pattern)) found.push(m[group]!);
  };
  if (JS.test(path)) {
    collect(/^export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|enum)\s+([A-Za-z_$][\w$]*)/gm);
  } else if (PY.test(path)) {
    collect(/^(?:async\s+)?def\s+([A-Za-z]\w*)\s*\(/gm);
    collect(/^class\s+([A-Za-z]\w*)/gm);
  } else if (GO.test(path)) {
    collect(/^func\s+(?:\([^)]*\)\s*)?([A-Z]\w*)\s*\(/gm);
    collect(/^type\s+([A-Z]\w*)\s+(?:struct|interface)/gm);
  } else if (JVM.test(path)) {
    collect(/^\s*(?:public\s+)?(?:abstract\s+|final\s+|data\s+|sealed\s+)*(?:class|interface|object|enum|record)\s+([A-Z]\w*)/gm);
  }
  return unique(found.filter((name) => !FRAMEWORK_EXPORTS.has(name)));
}

/** Settings and handlers frameworks read by name; they say nothing about what the file does. */
const FRAMEWORK_EXPORTS = new Set([
  "GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS",
  "metadata", "generateMetadata", "generateStaticParams", "generateViewport", "viewport", "revalidate", "dynamic",
  "dynamicParams", "runtime", "maxDuration", "fetchCache", "preferredRegion", "config", "experimental_ppr",
]);

const METHOD = "(get|post|put|patch|delete)";

/** Endpoints a file serves, e.g. "GET /users". Route paths come from the code or the caller. */
export function endpoints(path: string, source: string, route?: string): string[] {
  const found: string[] = [];
  // Comments often show example routes; only real code counts.
  const text = PY.test(path)
    ? source.replace(/^\s*#.*$/gm, "")
    : source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/.*$/gm, "$1");
  if (JS.test(path)) {
    // Next.js route handlers: export async function GET / export const POST.
    for (const m of text.matchAll(/^export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/gm)) {
      found.push(route ? `${m[1]} ${route}` : m[1]!);
    }
    // Express, Fastify, Hono: app.get("/x", ...), router.post('/x', ...).
    for (const m of text.matchAll(new RegExp(`\\b(?:app|router|server|api|route[rs]?)\\.${METHOD}\\(\\s*["'\`]([^"'\`]+)["'\`]`, "g"))) {
      found.push(`${m[1]!.toUpperCase()} ${m[2]}`);
    }
  } else if (PY.test(path)) {
    // FastAPI and Flask 2: @app.get("/x"), @router.post("/x").
    for (const m of text.matchAll(new RegExp(`^\\s*@\\w+\\.${METHOD}\\(\\s*["']([^"']+)["']`, "gm"))) {
      found.push(`${m[1]!.toUpperCase()} ${m[2]}`);
    }
    // Flask: @app.route("/x", methods=["POST"]).
    for (const m of text.matchAll(/^\s*@\w+\.route\(\s*["']([^"']+)["'](?:[^)]*methods\s*=\s*\[([^\]]*)\])?/gm)) {
      const methods = m[2] ? [...m[2].matchAll(/["'](\w+)["']/g)].map((x) => x[1]!.toUpperCase()) : ["GET"];
      for (const method of methods) found.push(`${method} ${m[1]}`);
    }
  } else if (GO.test(path)) {
    for (const m of text.matchAll(/\.(GET|POST|PUT|PATCH|DELETE|HandleFunc|Handle)\(\s*"([^"]+)"/g)) {
      found.push(m[1]!.startsWith("Handle") ? m[2]! : `${m[1]} ${m[2]}`);
    }
  } else if (JVM.test(path)) {
    for (const m of text.matchAll(/@(Get|Post|Put|Patch|Delete)Mapping\(\s*(?:value\s*=\s*)?"([^"]*)"/g)) {
      found.push(`${m[1]!.toUpperCase()} ${m[2]}`);
    }
  }
  return unique(found);
}

const BOILERPLATE = /copyright|license|eslint|prettier|@ts-|tslint|use client|use server|generated|do not edit|spdx|^#!|^-\*-/i;

/** The first sentence or two of the comment a file opens with, if it explains the file. */
export function leadingComment(path: string, text: string, options: { nearExport?: boolean } = {}): string | null {
  const head = text.replace(/^﻿/, "").slice(0, 3_000);
  let raw: string | undefined;
  if (PY.test(path)) {
    raw = head.match(/^(?:\s*#[^\n]*\n)*\s*(?:"""([\s\S]*?)"""|'''([\s\S]*?)''')/)?.slice(1).find(Boolean);
  } else {
    const body = head.replace(/^\s*(["'])use (client|server)\1;?\s*/, "");
    raw =
      body.match(/^\s*\/\*\*?([\s\S]*?)\*\//)?.[1] ??
      body.match(/^\s*((?:\/\/[^\n]*\n)+)/)?.[1]?.replace(/^\s*\/\/ ?/gm, "") ??
      // Or just above the file's main function or class, after the imports.
      (options.nearExport === false
        ? undefined
        : body.match(/\n\s*\/\*\*([\s\S]*?)\*\/\s*\n\s*export\s+(?:default\s+)?(?:async\s+)?(?:function|class)\b/)?.[1]);
  }
  if (!raw) return null;
  const textOnly = raw
    .split("\n")
    .map((line) => line.replace(/^\s*\*\s?/, "").trim())
    .filter((line) => line && !line.startsWith("@"))
    .join(" ")
    .replace(/\s+/g, " ")
    .replace(/\{@link\s+([^}]+)\}/g, "$1")
    .trim();
  if (textOnly.length < 12 || BOILERPLATE.test(textOnly) || !/[a-z]{3}/.test(textOnly)) return null;
  // A sentence ends at punctuation followed by a capital letter or the end, so "wrangler.jsonc" stays whole.
  const sentences = textOnly.match(/.+?(?:[.!?](?=\s+[A-Z(]|\s*$)|$)/g) ?? [textOnly];
  let summary = "";
  for (const sentence of sentences) {
    if (summary && summary.length + sentence.length > 220) break;
    summary += sentence;
  }
  summary = summary.trim();
  if (summary.length > 240) summary = `${summary.slice(0, 237).trimEnd()}…`;
  return /[.!?…]$/.test(summary) ? summary : `${summary}.`;
}
