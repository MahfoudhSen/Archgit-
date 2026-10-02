/**
 * Import and API-call extraction (spec 18, "Import/dependency analysis").
 * Regex based on purpose: it is fast, needs no per-language toolchain, and
 * the architecture map only needs which modules reference which.
 */

export type ExtractedImports = {
  /** Module specifiers as written in the source. */
  specifiers: string[];
  /** Paths of the app's own HTTP endpoints this file calls, e.g. "/api/users". */
  apiCalls: string[];
};

const JS_EXTENSIONS = /\.(m|c)?(j|t)sx?$|\.(vue|svelte|astro)$/;

function stripJsComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
}

function unique(values: Iterable<string>): string[] {
  return [...new Set(values)];
}

function jsImports(source: string): ExtractedImports {
  const code = stripJsComments(source);
  const specifiers: string[] = [];
  const patterns = [
    /\bimport\s+(?:type\s+)?(?:[\w$*{}\s,]+?\s+from\s+)?["']([^"'\n]+)["']/g,
    /\bexport\s+(?:type\s+)?(?:\*|\{[^}]*\}|\*\s+as\s+\w+)\s+from\s+["']([^"'\n]+)["']/g,
    /\brequire\(\s*["']([^"'\n]+)["']\s*\)/g,
    /\bimport\(\s*["']([^"'\n]+)["']\s*\)/g,
  ];
  for (const pattern of patterns) {
    for (const match of code.matchAll(pattern)) specifiers.push(match[1]!);
  }

  // fetch("/api/users"), axios.get(`/api/users/${id}`), etc.
  const apiCalls: string[] = [];
  for (const match of code.matchAll(/["'`](\/api\/[^"'`\s?#]*)/g)) {
    const path = match[1]!.replace(/\$\{[^}]*\}/g, ":param").replace(/\/+$/, "");
    if (path) apiCalls.push(path);
  }
  return { specifiers: unique(specifiers), apiCalls: unique(apiCalls) };
}

function pythonImports(source: string): ExtractedImports {
  const specifiers: string[] = [];
  for (const match of source.matchAll(/^[ \t]*from[ \t]+(\.*[\w.]*)[ \t]+import[ \t]+(\([^)]*\)|[\w*, \t]+)/gm)) {
    const moduleName = match[1]!;
    // "from . import views" refers to sibling modules by name.
    if (/^\.+$/.test(moduleName)) {
      for (const name of match[2]!.replace(/[()]/g, "").split(",")) {
        const trimmed = name.trim().split(/\s+as\s+/)[0];
        if (trimmed && trimmed !== "*") specifiers.push(`${moduleName}${trimmed}`);
      }
    } else {
      specifiers.push(moduleName);
    }
  }
  for (const match of source.matchAll(/^[ \t]*import[ \t]+([\w.]+(?:[ \t]+as[ \t]+\w+)?(?:[ \t]*,[ \t]*[\w.]+(?:[ \t]+as[ \t]+\w+)?)*)/gm)) {
    for (const part of match[1]!.split(",")) specifiers.push(part.trim().split(/\s+as\s+/)[0]!);
  }
  return { specifiers: unique(specifiers), apiCalls: [] };
}

function goImports(source: string): ExtractedImports {
  const specifiers: string[] = [];
  for (const match of source.matchAll(/^\s*import\s+(?:\w+\s+)?"([^"]+)"/gm)) specifiers.push(match[1]!);
  for (const block of source.matchAll(/^\s*import\s*\(([\s\S]*?)\)/gm)) {
    for (const match of block[1]!.matchAll(/"([^"]+)"/g)) specifiers.push(match[1]!);
  }
  return { specifiers: unique(specifiers), apiCalls: [] };
}

function jvmImports(source: string): ExtractedImports {
  const specifiers: string[] = [];
  for (const match of source.matchAll(/^\s*import\s+(?:static\s+)?([\w.]+)(?:\.\*)?\s*;?\s*$/gm)) {
    specifiers.push(match[1]!);
  }
  return { specifiers: unique(specifiers), apiCalls: [] };
}

export function extractImports(path: string, source: string): ExtractedImports {
  if (JS_EXTENSIONS.test(path)) return jsImports(source);
  if (path.endsWith(".py")) return pythonImports(source);
  if (path.endsWith(".go")) return goImports(source);
  if (/\.(java|kt|kts|scala)$/.test(path)) return jvmImports(source);
  return { specifiers: [], apiCalls: [] };
}

/** Files worth reading for imports: code the map is built from. */
export function isParseable(path: string): boolean {
  return JS_EXTENSIONS.test(path) || /\.(py|go|java|kt|kts|scala)$/.test(path) || isSchemaFile(path);
}

/** Files that describe the database and are classified from their content. */
export function isSchemaFile(path: string): boolean {
  return /\.(sql|prisma)$/.test(path);
}
