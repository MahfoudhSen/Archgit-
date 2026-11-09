import type { ArchitectureEdge, ArchitectureNode } from "@/lib/architecture/types";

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
const CONFIG_NAME = /(^|\/)(package(-lock)?\.json|tsconfig[\w.-]*\.json|\.?eslintrc[\w.]*|\.prettierrc[\w.]*|renovate\.json|dependabot\.ya?ml|\.markdownlint[\w.]*|pnpm-lock\.yaml|yarn\.lock|\.editorconfig|vercel\.json|netlify\.toml)$/;
const SKIP_SECTIONS = /^(table of )?contents$|^toc$|^index$/i;
const MAX_SECTIONS = 18;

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
    const entry = line.match(/^\s*[-*+]\s+(?:\*\*)?\[([^\]]+)\]\(/) ?? line.match(/^\s*\|\s*\[([^\]]+)\]\(/);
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
  const edge = (source: string, target: string, relationship: ArchitectureEdge["relationship"], label: string) =>
    edges.push({ id: `${source}->${target}`, source, target, relationship, weight: 1, label });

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

  const shown = sections.slice(0, MAX_SECTIONS);
  const rest = sections.slice(MAX_SECTIONS);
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
      name: "Other sections",
      type: "component",
      layer: "frontend",
      group: "README section",
      description: `${rest.length} more sections: ${listOf(rest.map((s) => s.title), 6)}.`,
      files: [readmePath],
      fileCount: 1,
      concepts: [],
      detail: count ? `${count} entries` : `${rest.length} sections`,
      highlights: rest.slice(0, 8).map((s) => s.title),
    });
    edge("docs:readme", "docs:section:other", "renders", "contains");
  }

  // Other writing: docs folders and translated READMEs.
  const otherDocs = input.paths.filter((p) => /\.(md|mdx|markdown|rst)$/i.test(p) && p !== readmePath && !/^\.github\//.test(p));
  if (otherDocs.length) {
    nodes.push({
      id: "docs:pages",
      name: "Other docs",
      type: "page",
      layer: "frontend",
      description: `More written pages, such as ${listOf(otherDocs.map(baseName), 3)}.`,
      files: otherDocs.slice(0, 200),
      fileCount: otherDocs.length,
      concepts: ["Documentation"],
    });
  }

  const data = input.paths.filter((p) => DATA_PATH.test(p) && !CONFIG_NAME.test(p) && !WORKFLOW_PATH.test(p) && !/^\.github\//.test(p));
  const scripts = input.paths.filter((p) => SCRIPT_PATH.test(p) && !/(^|\/)(node_modules|test|tests|__tests__)\//.test(p) && !/\.config\.(m|c)?[jt]s$/.test(p));
  const workflows = input.paths.filter((p) => WORKFLOW_PATH.test(p));

  if (data.length) {
    nodes.push({
      id: "docs:data",
      name: "List data",
      type: "model",
      layer: "data",
      description: `Structured files the content is kept in, such as ${listOf(data.map(baseName), 3)}.`,
      files: data.slice(0, 200),
      fileCount: data.length,
      concepts: ["Structured data"],
    });
  }
  if (scripts.length) {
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
    const scriptText = scripts.map((p) => input.contents.get(p) ?? "").join("\n");
    if (/readme/i.test(scriptText)) edge("docs:scripts", "docs:readme", "uses", "writes");
    if (data.length && data.some((p) => scriptText.includes(baseName(p)))) edge("docs:scripts", "docs:data", "uses", "reads");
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
    if (scripts.length && scripts.some((p) => workflowText.includes(baseName(p)) || workflowText.includes(p))) {
      edge("docs:workflows", "docs:scripts", "uses", "runs");
    } else if (/readme|markdown|\.md\b/i.test(workflowText)) {
      edge("docs:workflows", "docs:readme", "uses", "reads");
    }
  }

  return { nodes, edges };
}
