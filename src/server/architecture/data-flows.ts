/**
 * Connections made through shared files instead of imports: one script saves
 * data_clean.csv and another loads it. Common in Python data projects.
 *
 * Deliberately cautious. A path counts only when it can be read from the code
 * (a literal, a simple variable, or os.path.join/Path with a literal ending),
 * so names built while the program runs produce no arrow rather than a guess.
 */

export type DataFlows = { reads: string[]; writes: string[] };
export type DataLink = { writer: string; reader: string; file: string };

const DATA_EXTENSIONS = /\.(csv|tsv|json|jsonl|parquet|feather|xlsx?|pkl|pickle|joblib|npy|npz|h5|hdf5|pt|pth|onnx|sqlite3?|db)$/i;

const FIRST_ARG_WRITES = /\.to_(?:csv|json|parquet|excel|pickle|feather|hdf)\(|\b(?:np|numpy)\.savez?\(/g;
const SECOND_ARG_WRITES = /\b(?:joblib\.dump|torch\.save)\(/g;
const FIRST_ARG_READS = /\b(?:pd|pandas)\.read_\w+\(|\b(?:joblib|torch|np|numpy)\.load\(/g;
const OPEN_CALL = /(?<![\w.])open\(/g;

function stripComments(source: string): string {
  return source
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");
}

/** Top-level arguments of the call whose "(" is just before `start`. */
function callArguments(source: string, start: number): string[] {
  const args: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = "";
  for (let i = start; i < source.length; i++) {
    const char = source[i]!;
    if (quote) {
      current += char;
      if (char === "\\") current += source[++i] ?? "";
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
    } else if ("([{".includes(char)) {
      depth++;
      current += char;
    } else if (")]}".includes(char)) {
      if (depth === 0) {
        if (current.trim()) args.push(current.trim());
        return args;
      }
      depth--;
      current += char;
    } else if (char === "," && depth === 0) {
      args.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  return args;
}

const LITERAL = /(?<![A-Za-z_])["']([^"'\n]*)["']/g;

/** The literal path an expression spells out, if it can be read without running it. */
function literalPath(expression: string): string | null {
  const text = expression.trim();
  if (/(?<![A-Za-z_])[fF][rR]?["']|(?<![A-Za-z_])[rR][fF]["']/.test(text)) return null;
  const parts = [...text.matchAll(LITERAL)].map((match) => match[1]!);
  if (!parts.length) return null;
  // The name must come last: join(base, name_variable) doesn't say which file it is.
  if (!/["']\s*\)*$/.test(text)) return null;
  return parts.join("/");
}

/** Variables assigned a single readable path. Reassigned names can't be trusted. */
function pathVariables(source: string): Map<string, string> {
  const found = new Map<string, string | null>();
  for (const match of source.matchAll(/^[ \t]*([A-Za-z_]\w*)[ \t]*=[ \t]*([^=\n].*)$/gm)) {
    const value = literalPath(match[2]!);
    const name = match[1]!;
    if (!value || !DATA_EXTENSIONS.test(value)) continue;
    found.set(name, found.has(name) && found.get(name) !== value ? null : value);
  }
  const variables = new Map<string, string>();
  for (const [name, value] of found) if (value) variables.set(name, value);
  return variables;
}

/** Scripts run from different folders, so only the path inside the project is compared. */
function normalize(path: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) return null;
  const parts = path
    .replace(/\\/g, "/")
    .split("/")
    .filter((part) => part && part !== "." && part !== "..");
  const normalized = parts.join("/");
  return DATA_EXTENSIONS.test(normalized) ? normalized : null;
}

export function extractDataFlows(path: string, rawSource: string): DataFlows {
  if (!path.endsWith(".py")) return { reads: [], writes: [] };
  const source = stripComments(rawSource);
  const variables = pathVariables(source);
  const resolve = (argument: string | undefined) => {
    if (!argument || /^\w+\s*=/.test(argument)) return null;
    const value = /^[A-Za-z_]\w*$/.test(argument) ? variables.get(argument) : literalPath(argument);
    return value ? normalize(value) : null;
  };

  const reads = new Set<string>();
  const writes = new Set<string>();
  const scan = (pattern: RegExp, handle: (args: string[]) => void) => {
    for (const match of source.matchAll(pattern)) handle(callArguments(source, match.index + match[0].length));
  };
  const add = (set: Set<string>, value: string | null) => {
    if (value) set.add(value);
  };
  scan(FIRST_ARG_WRITES, (args) => add(writes, resolve(args[0])));
  scan(SECOND_ARG_WRITES, (args) => add(writes, resolve(args[1])));
  scan(FIRST_ARG_READS, (args) => add(reads, resolve(args[0])));
  scan(OPEN_CALL, (args) => {
    const mode = args.slice(1).find((arg) => /^(mode\s*=\s*)?["']/.test(arg)) ?? "";
    add(/[wax]/.test(mode.replace(/^mode\s*=\s*/, "")) ? writes : reads, resolve(args[0]));
  });
  return { reads: [...reads].sort(), writes: [...writes].sort() };
}

/** One link for each file that one script saves and a different script loads. */
export function linkDataFlows(flows: Map<string, DataFlows>): DataLink[] {
  const links: DataLink[] = [];
  for (const [writer, written] of flows) {
    for (const file of written.writes) {
      for (const [reader, read] of flows) {
        if (reader !== writer && read.reads.includes(file)) links.push({ writer, reader, file });
      }
    }
  }
  return links;
}
