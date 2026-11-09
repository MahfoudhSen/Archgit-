import type { ArchitectureEdge, ArchitectureNode } from "@/lib/architecture/types";

import { exportedNames, leadingComment } from "./code-facts";

/**
 * Maps repositories that are mostly writing, such as curated "awesome" lists,
 * guides and documentation: the README and its sections, the data files, and
 * the scripts and automation that keep it up to date. Everything shown is read
 * from the files; nothing is guessed.
 */

export const README_PATH = /^readme(\.(md|markdown|rst|txt))?$/i;
export const WORKFLOW_PATH = /^\.github\/workflows\/[^/]+\.ya?ml$/;
const SCRIPT_PATH = /\.(m|c)?(j|t)s$|\.(py|rb|sh|go|swift)$/;
const DATA_PATH = /\.(json|ya?ml|toml|csv|tsv)$/;
const CONFIG_NAME = /(^|\/)(package(-lock)?\.json|tsconfig[\w.-]*\.json|\.?eslintrc[\w.]*|\.prettierrc[\w.]*|renovate\.json|dependabot\.ya?ml|\.markdownlint[\w.]*|pnpm-lock\.yaml|yarn\.lock|\.editorconfig|vercel\.json|netlify\.toml|_config\.ya?ml|mkdocs\.ya?ml|docker-compose\.ya?ml|\.pre-commit-config\.ya?ml)$/;
const SKIP_SECTIONS = /^(table of )?contents$|^toc$|^index$/i;
const MAX_SECTIONS = 18;
const MAX_SCRIPT_PARTS = 5;
const LOW_VALUE = /^(sponsor|support|donat|licen[cs]e|contribut|acknowledg|credits|star history|contact|faq|table of contents)/i;
const API_NAMES: Record<string, string> = {
  "api.github.com": "GitHub API",
  "api.openai.com": "OpenAI API",
  "api.anthropic.com": "Claude API",
  "api.twitter.com": "Twitter API",
  "api.stripe.com": "Stripe API",
};

type Section = { title: string; entries: string[]; subsections: string[] };

/** H2 sections of a Markdown README, with the linked entries listed under each. */
export function readmeSections(markdown: string): Section[] {
  const sections: Section[] = [];
  let current: Section | null = null;
  let fence = false;
  for (const line of markdown.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence) continue;
    const h2 = line.match(/^##\s+(.+?)(?:\s+#+)?\s*$/);
    if (h2) {
      current = { title: stripMarkdown(h2[1]!), entries: [], subsections: [] };
      sections.push(current);
      continue;
    }
    if (!current) continue;
    const h3 = line.match(/^#{3,4}\s+(.+?)(?:\s+#+)?\s*$/);
    if (h3) {
      current.subsections.push(stripMarkdown(h3[1]!));
      continue;
    }
    // A list item that links somewhere, or a table row's first link (ranking tables put a number first).
    const entry = line.match(/^\s*[-*+]\s+(?:\*\*)?\[([^\]]+)\]\(/) ?? line.match(/^\s*\|[^[\n]*?\[([^\]]+)\]\(/);
    if (entry) current.entries.push(stripMarkdown(entry[1]!));
  }
  return sections.filter((s) => s.title && !SKIP_SECTIONS.test(s.title));
}

function stripMarkdown(text: string): string {
  return text
    // Markdown escapes ("C\+\+", "C\#") are for the renderer, not the reader.
    .replace(/\\([\\`*_{}[\]()#+\-.!|])/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/[*_`~]/g, "")
    .replace(/:[a-z0-9_+-]+:/g, "")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "section";

const listOf = (items: string[], max: number) => {
  const shown = items.slice(0, max);
  if (shown.length <= 1) return shown.join("");
  return `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}`;
};

const workflowName = (text: string | undefined, path: string) =>
  text?.match(/^name:\s*["']?([^"'\n]+)["']?\s*$/m)?.[1]?.trim() ?? path.split("/").pop()!.replace(/\.ya?ml$/, "");

const baseName = (path: string) => path.split("/").pop()!;

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The top folder most of these files share (80% or more), if any. */
function sharedFolder(paths: string[]): string | null {
  if (!paths.length) return null;
  const counts = new Map<string, number>();
  for (const path of paths) if (path.includes("/")) counts.set(path.split("/")[0]!, (counts.get(path.split("/")[0]!) ?? 0) + 1);
  const [top, count] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
  return top && count! >= paths.length * 0.8 ? top : null;
}

const mentionsFolder = (text: string, folder: string) => new RegExp(`["'\`/]${escapeRegExp(folder)}/`).test(text) || text.includes(`'${folder}'`) || text.includes(`"${folder}"`);

/** Hosts of web APIs a script calls, from URLs in its code (comments are skipped). */
function apiHosts(text: string): string[] {
  const code = text.replace(/^\s*(#|\/\/).*$/gm, "");
  const hosts = new Set<string>();
  for (const m of code.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi)) {
    const host = m[1]!.toLowerCase();
    if (/^api\.|\.api\.|^graphql\./.test(host) || API_NAMES[host]) hosts.add(host);
  }
  return [...hosts].slice(0, 4);
}

/** One line on what a script is for: its own opening comment, or what it plainly does. */
function scriptPurpose(path: string, text: string): string {
  if (path.endsWith(".sh")) {
    // What the script does, from its own commands.
    const steps: string[] = [];
    if (/^\s*git pull\b/m.test(text)) steps.push("pulls the latest code");
    for (const m of text.matchAll(/^\s*(?:python3?|node|bash|sh|ruby|go run)\s+([\w./-]+\.\w+)/gm)) steps.push(`runs ${baseName(m[1]!)}`);
    if (/^\s*git commit\b/m.test(text) && /^\s*git push\b/m.test(text)) steps.push("commits and pushes the results");
    // A crontab line such as "0 12 * * *" = every day at 12:00.
    const cron = text.match(/(?:^|\s)(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+\*\s/m);
    const when = cron ? `every day at ${cron[2]!.padStart(2, "0")}:${cron[1]!.padStart(2, "0")}` : /cron/i.test(text) ? "on a schedule (cron)" : "";
    const does = steps.length ? `It ${listOf([...new Set(steps)], 4)}.` : "";
    if (when) return `A shell script run ${when}.${does ? ` ${does}` : ""}`;
    return does ? `A shell script. ${does}` : "A shell script.";
  }
  const defined = exportedNames(path, text);
  return leadingComment(path, text) ?? (defined.length ? `Defines ${listOf(defined, 4)}.` : "A script in the repository.");
}

/**
 * Parts for a writing-first repository. Returns nothing when there is no
 * README with sections, so code repositories are never affected.
 */
export function buildDocsMap(input: { paths: string[]; contents: Map<string, string> }): {
  nodes: ArchitectureNode[];
  edges: ArchitectureEdge[];
} {
  const readmePath = input.paths.find((p) => README_PATH.test(p));
  const readme = readmePath ? input.contents.get(readmePath) : undefined;
  if (!readmePath || !readme) return { nodes: [], edges: [] };
  const sections = readmeSections(readme);
  if (!sections.length) return { nodes: [], edges: [] };

  const nodes: ArchitectureNode[] = [];
  const edges: ArchitectureEdge[] = [];
  const edge = (source: string, target: string, relationship: ArchitectureEdge["relationship"], label: string) => {
    if (source === target || edges.some((e) => e.id === `${source}->${target}`)) return;
    edges.push({ id: `${source}->${target}`, source, target, relationship, weight: 1, label });
  };

  const totalEntries = sections.reduce((sum, s) => sum + s.entries.length, 0);
  nodes.push({
    id: "docs:readme",
    name: "README",
    type: "page",
    layer: "frontend",
    description: totalEntries
      ? `The main page readers see on GitHub. It lists ${totalEntries} entries across ${sections.length} sections.`
      : `The main page readers see on GitHub, organized into ${sections.length} sections.`,
    files: [readmePath],
    fileCount: 1,
    concepts: ["Documentation", "Markdown"],
    highlights: sections.slice(0, 8).map((s) => s.title),
  });

  // Long READMEs (one section per language, say) keep the first few that matter and fold the rest.
  const many = sections.length > 10;
  const shown = many ? sections.filter((s) => !LOW_VALUE.test(s.title)).slice(0, 5) : sections.slice(0, MAX_SECTIONS);
  const rest = sections.filter((s) => !shown.includes(s));
  const used = new Set<string>();
  for (const section of shown) {
    let id = `docs:section:${slug(section.title)}`;
    for (let n = 2; used.has(id); n += 1) id = `docs:section:${slug(section.title)}-${n}`;
    used.add(id);
    const count = section.entries.length;
    nodes.push({
      id,
      name: section.title,
      type: "component",
      layer: "frontend",
      group: "README section",
      description: count
        ? count === 1
          ? `A section of the README with one entry: ${section.entries[0]}.`
          : `A section of the README with ${count} entries, for example ${listOf(section.entries, 3)}.`
        : section.subsections.length
          ? `A section of the README covering ${listOf(section.subsections, 4)}.`
          : "A section of the README.",
      files: [readmePath],
      fileCount: 1,
      concepts: [],
      detail: count ? `${count} entr${count === 1 ? "y" : "ies"}` : section.subsections.length ? `${section.subsections.length} subsections` : "Section",
      highlights: (section.subsections.length ? section.subsections : section.entries).slice(0, 8),
    });
    edge("docs:readme", id, "renders", count ? `lists ${count}` : "contains");
  }
  if (rest.length) {
    const count = rest.reduce((sum, s) => sum + s.entries.length, 0);
    nodes.push({
      id: "docs:section:other",
      name: shown.length ? `${rest.length} more sections` : `${rest.length} sections`,
      type: "component",
      layer: "frontend",
      group: "README section",
      description: `${rest.length} ${shown.length ? "more " : ""}sections of the README: ${listOf(rest.map((s) => s.title), 8)}.`,
      files: [readmePath],
      fileCount: 1,
      concepts: [],
      detail: count ? `${count} entries` : `${rest.length} sections`,
      highlights: rest.slice(0, 12).map((s) => s.title),
    });
    edge("docs:readme", "docs:section:other", "renders", "contains");
  }

  // Other writing: docs folders and translated READMEs, named by their folder when they share one.
  const otherDocs = input.paths.filter((p) => /\.(md|mdx|markdown|rst)$/i.test(p) && p !== readmePath && !/^\.github\//.test(p));
  const docsFolder = sharedFolder(otherDocs);
  if (otherDocs.length) {
    nodes.push({
      id: "docs:pages",
      name: docsFolder ? `${docsFolder} pages` : "Other docs",
      type: "page",
      layer: "frontend",
      description: `${otherDocs.length} more written page${otherDocs.length === 1 ? "" : "s"}${docsFolder ? ` in ${docsFolder}/` : ""}, such as ${listOf(otherDocs.map(baseName), 3)}.`,
      files: otherDocs.slice(0, 200),
      fileCount: otherDocs.length,
      concepts: ["Documentation"],
    });
  }

  const data = input.paths.filter((p) => DATA_PATH.test(p) && !CONFIG_NAME.test(p) && !WORKFLOW_PATH.test(p) && !/^\.github\//.test(p));
  const dataFolder = sharedFolder(data);
  // Scripts that run or use others come first, so the map reads left to right along the chain.
  const scriptCalls = (from: string, to: string) => {
    if (from === to) return false;
    const text = input.contents.get(from) ?? "";
    const stem = baseName(to).replace(/\.[^.]+$/, "");
    return text.includes(to) || text.includes(baseName(to)) || new RegExp(`\\b(import|from)\\s+${escapeRegExp(stem)}\\b`).test(text);
  };
  const scriptFiles = input.paths.filter((p) => SCRIPT_PATH.test(p) && !/(^|\/)(node_modules|test|tests|__tests__)\//.test(p) && !/\.config\.(m|c)?[jt]s$/.test(p));
  const depth = (path: string, seen = new Set<string>()): number =>
    seen.has(path) ? 0 : Math.max(0, ...scriptFiles.filter((other) => scriptCalls(other, path)).map((other) => 1 + depth(other, new Set([...seen, path]))));
  const scripts = scriptFiles.length <= MAX_SCRIPT_PARTS ? [...scriptFiles].sort((a, b) => depth(a) - depth(b) || a.localeCompare(b)) : scriptFiles;
  const workflows = input.paths.filter((p) => WORKFLOW_PATH.test(p));

  if (data.length) {
    nodes.push({
      id: "docs:data",
      name: dataFolder ? `${dataFolder} files` : "Data files",
      type: "model",
      layer: "data",
      description: `${data.length} structured file${data.length === 1 ? "" : "s"} the content is kept in${dataFolder ? `, in ${dataFolder}/` : ""}, such as ${listOf((dataFolder ? data.filter((p) => p.startsWith(`${dataFolder}/`)) : data).map(baseName), 2)}.`,
      files: data.slice(0, 200),
      fileCount: data.length,
      concepts: ["Structured data"],
    });
  }

  // Scripts: each its own part when there are only a few, so you can see which one does what.
  const scriptIds = new Map<string, string>();
  if (scripts.length && scripts.length <= MAX_SCRIPT_PARTS) {
    for (const path of scripts) {
      const id = `docs:script:${slug(path)}`;
      scriptIds.set(path, id);
      const text = input.contents.get(path) ?? "";
      nodes.push({
        id,
        name: baseName(path),
        type: "worker",
        layer: "backend",
        description: scriptPurpose(path, text),
        files: [path],
        fileCount: 1,
        concepts: path.endsWith(".sh") ? ["Automation", "Shell"] : ["Automation"],
        ...(exportedNames(path, text).length ? { highlights: exportedNames(path, text).slice(0, 8) } : {}),
      });
    }
    // One script running or importing another.
    for (const from of scripts) {
      for (const to of scripts) {
        if (scriptCalls(from, to)) edge(scriptIds.get(from)!, scriptIds.get(to)!, "uses", from.endsWith(".sh") ? "runs" : "uses");
      }
    }
  } else if (scripts.length) {
    nodes.push({
      id: "docs:scripts",
      name: "Scripts",
      type: "worker",
      layer: "backend",
      description: `Code that helps build or check the content, such as ${listOf(scripts.map(baseName), 3)}.`,
      files: scripts.slice(0, 200),
      fileCount: scripts.length,
      concepts: ["Automation"],
    });
    for (const path of scripts) scriptIds.set(path, "docs:scripts");
  }

  // What each script touches: the README, the docs and data folders, and outside APIs.
  const apis = new Map<string, string>();
  for (const [path, id] of scriptIds) {
    const text = input.contents.get(path) ?? "";
    const writes = /\bwrite|to_csv|open\([^)]*['"]w|writeFile|dump\(/i.test(text);
    if (/readme/i.test(text)) edge(id, "docs:readme", "uses", writes ? "writes" : "reads");
    if (docsFolder && mentionsFolder(text, docsFolder)) edge(id, "docs:pages", "uses", writes ? "writes" : "reads");
    if (data.length && ((dataFolder && mentionsFolder(text, dataFolder)) || data.some((p) => text.includes(baseName(p))))) {
      edge(id, "docs:data", "uses", writes ? "writes" : "reads");
    }
    for (const host of apiHosts(text)) {
      const apiId = `docs:api:${slug(host)}`;
      if (!apis.has(apiId)) apis.set(apiId, host);
      edge(id, apiId, "integrates", "calls");
    }
  }
  for (const [id, host] of apis) {
    nodes.push({
      id,
      name: API_NAMES[host] ?? host,
      type: "external",
      layer: "external",
      description: `An outside service the scripts call at ${host}.`,
      files: [],
      fileCount: 0,
      concepts: ["External API"],
    });
  }

  if (workflows.length) {
    const names = workflows.map((p) => workflowName(input.contents.get(p), p));
    nodes.push({
      id: "docs:workflows",
      name: "GitHub Actions",
      type: "worker",
      layer: "backend",
      description: `Automated jobs that run on GitHub: ${listOf(names, 4)}.`,
      files: workflows,
      fileCount: workflows.length,
      concepts: ["Continuous integration"],
      highlights: names.slice(0, 8),
    });
    const workflowText = workflows.map((p) => input.contents.get(p) ?? "").join("\n");
    const ran = [...scriptIds].filter(([path]) => workflowText.includes(baseName(path)) || workflowText.includes(path));
    for (const id of new Set(ran.map(([, id]) => id))) edge("docs:workflows", id, "uses", "runs");
    if (!ran.length && /readme|markdown|\.md\b/i.test(workflowText)) edge("docs:workflows", "docs:readme", "uses", "reads");
  }

  return { nodes, edges };
}
