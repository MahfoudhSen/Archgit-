import { supportFolder } from "./all-files";
import { humanize } from "./humanize";
import { type Architecture, type ArchitectureEdge, type ArchitectureNode, edgeText, LAYERS, type LayerId, type Relationship } from "./types";

/**
 * Turns a full analysis into a diagram people can read at a glance, in the
 * spirit of GitDiagram: a handful of named sections (the apps or subsystems in
 * the repository), the most important parts of each, and one labeled arrow per
 * pair of connected parts. Smaller parts fold into a "+N more" box that opens
 * the section, so a large codebase becomes a few sections instead of a web.
 */

export type SectionTone = "blue" | "teal" | "mint" | "amber" | "rose" | "indigo" | "slate";

export type Section = {
  id: string;
  title: string;
  /** The folder the section lives in, when it has one ("backend/"). */
  folder: string | null;
  tone: SectionTone;
  nodeIds: string[];
};

export type OverviewNode =
  | { kind: "part"; id: string; node: ArchitectureNode; sectionId: string | null; key: boolean }
  | { kind: "more"; id: string; sectionId: string; members: ArchitectureNode[] };

export type OverviewEdge = {
  id: string;
  source: string;
  target: string;
  /** The strongest kind of link between the two boxes. */
  relationship: Relationship;
  /** A short verb or two: "calls", "renders", "uses". */
  label: string;
  /** How many underlying connections this arrow stands for. */
  count: number;
  /** Dashed: helper imports, inferred, or a saved file one part loads. */
  dashed: boolean;
  /** The connections it stands for. */
  edges: ArchitectureEdge[];
  /**
   * Main arrows are always drawn and shape the layout. The rest (shared-helper
   * imports) appear only around the part being pointed at, as GitDiagram keeps
   * a diagram to the connections that explain the app.
   */
  primary: boolean;
};

export type Overview = { sections: Section[]; nodes: OverviewNode[]; edges: OverviewEdge[] };

/** Most parts shown per section before the rest fold into "+N more". */
export const PARTS_PER_SECTION = 6;
/** The whole overview aims for at most this many boxes. */
export const OVERVIEW_BUDGET = 22;

const LAYER_RANK = new Map<LayerId, number>(LAYERS.map((layer, i) => [layer.id, i]));
const LAYER_TONE: Record<LayerId, SectionTone> = {
  frontend: "blue",
  api: "indigo",
  backend: "teal",
  data: "mint",
  external: "amber",
};
const LAYER_SECTION_TITLE: Record<LayerId, string> = {
  frontend: "Screens & UI",
  api: "API",
  backend: "Logic & services",
  data: "Data",
  external: "Outside services",
};
const TONE_CYCLE: SectionTone[] = ["blue", "teal", "indigo", "mint", "rose", "amber"];
/** Folders that hold several apps, so the app is the folder below. */
const CONTAINER_DIRS = new Set(["packages", "apps", "services", "libs", "modules", "projects", "src"]);

/** Where a part's code lives: "frontend", "backend", "packages/funbox"; null when it has no files. */
export function codeRoot(node: ArchitectureNode): string | null {
  const roots = new Map<string, number>();
  for (const file of node.files) {
    const parts = file.split("/");
    if (parts.length < 2) continue;
    const root = CONTAINER_DIRS.has(parts[0]!) && parts.length > 2 ? `${parts[0]}/${parts[1]}` : parts[0]!;
    roots.set(root, (roots.get(root) ?? 0) + 1);
  }
  let best: string | null = null;
  for (const [root, count] of roots) if (!best || count > roots.get(best)!) best = root;
  return best;
}

/**
 * The sections: each project, or each top folder holding its own app
 * (frontend/, backend/), or, for a single app, its layers. Outside services
 * stay outside every section, like GitDiagram's external actors.
 */
export function sectionsFor(architecture: Architecture): Section[] {
  const inside = architecture.nodes.filter((n) => n.layer !== "external" && !n.support);
  const sectionOf = new Map<string, { key: string; title: string; folder: string | null; layer?: LayerId }>();

  const projects = new Set(inside.flatMap((n) => (n.project ? [n.project] : [])));
  const roots = new Map<string, number>();
  for (const node of inside) {
    const root = codeRoot(node);
    if (root) roots.set(root, (roots.get(root) ?? 0) + 1);
  }
  // Separate apps: at least two folders that each hold two or more parts.
  const appRoots = new Set([...roots].filter(([, count]) => count >= 2).map(([root]) => root));
  // Small packages side by side (packages/a, packages/b) become one section for their folder.
  const containers = new Map<string, number>();
  for (const [root, count] of roots) {
    if (appRoots.has(root) || !root.includes("/")) continue;
    const container = root.split("/")[0]!;
    containers.set(container, (containers.get(container) ?? 0) + count);
  }
  const containerOf = (root: string | null) => {
    if (!root || appRoots.has(root) || !root.includes("/")) return null;
    const container = root.split("/")[0]!;
    return (containers.get(container) ?? 0) >= 2 ? container : null;
  };
  for (const [container, count] of containers) if (count >= 2) appRoots.add(container);

  // Parts outside every app folder join the app they connect to most.
  const neighbours = new Map<string, string[]>();
  for (const edge of architecture.edges) {
    neighbours.set(edge.source, [...(neighbours.get(edge.source) ?? []), edge.target]);
    neighbours.set(edge.target, [...(neighbours.get(edge.target) ?? []), edge.source]);
  }
  const byIdAll = new Map(architecture.nodes.map((n) => [n.id, n]));
  const homeRoot = (node: ArchitectureNode): string | null => {
    const root = codeRoot(node);
    if (root && appRoots.has(root)) return root;
    const container = containerOf(root);
    if (container) return container;
    const votes = new Map<string, number>();
    for (const id of neighbours.get(node.id) ?? []) {
      const other = byIdAll.get(id);
      const otherRoot = other ? codeRoot(other) : null;
      if (otherRoot && appRoots.has(otherRoot)) votes.set(otherRoot, (votes.get(otherRoot) ?? 0) + 1);
    }
    return [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  };

  // Detailed (AI) maps name their own subsystems; those are the best sections.
  const groups = new Set(inside.flatMap((n) => (n.group ? [n.group] : [])));
  const useGroups = groups.size >= 2 && inside.filter((n) => n.group).length >= inside.length * 0.6;

  for (const node of inside) {
    if (projects.size > 1 && node.project) {
      sectionOf.set(node.id, { key: `project:${node.project}`, title: node.project, folder: null });
      continue;
    }
    if (useGroups) {
      const group = node.group ?? "Other";
      sectionOf.set(node.id, { key: `group:${group}`, title: group, folder: null });
      continue;
    }
    if (appRoots.size > 1) {
      const root = homeRoot(node);
      if (root) {
        const name = root.split("/").pop()!;
        sectionOf.set(node.id, { key: `root:${root}`, title: humanize(name), folder: `${root}/` });
      } else {
        sectionOf.set(node.id, { key: "other", title: "Other", folder: null });
      }
      continue;
    }
    sectionOf.set(node.id, { key: `layer:${node.layer}`, title: LAYER_SECTION_TITLE[node.layer], folder: null, layer: node.layer });
  }

  const sections = new Map<string, Section & { rank: number }>();
  for (const node of inside) {
    const info = sectionOf.get(node.id)!;
    let section = sections.get(info.key);
    if (!section) {
      section = { id: info.key, title: info.title, folder: info.folder, tone: "blue", nodeIds: [], rank: 0 };
      sections.set(info.key, section);
    }
    section.nodeIds.push(node.id);
  }
  const byId = new Map(architecture.nodes.map((n) => [n.id, n]));
  // Order top to bottom by where each section sits in the app (screens first).
  const ordered = [...sections.values()].map((section) => {
    const ranks = section.nodeIds.map((id) => LAYER_RANK.get(byId.get(id)!.layer) ?? 0);
    section.rank = ranks.reduce((a, b) => a + b, 0) / ranks.length;
    return section;
  });
  ordered.sort((a, b) => a.rank - b.rank || b.nodeIds.length - a.nodeIds.length || a.title.localeCompare(b.title));
  const usedTones = new Set<SectionTone>();
  const appSections = ordered.map(({ rank: _rank, ...section }, index) => {
    // A section's colour says what it mostly is; repeats get the next free colour.
    const counts = new Map<LayerId, number>();
    for (const id of section.nodeIds) counts.set(byId.get(id)!.layer, (counts.get(byId.get(id)!.layer) ?? 0) + 1);
    const main = [...counts].sort((a, b) => b[1] - a[1])[0]![0];
    let tone = LAYER_TONE[main];
    if (usedTones.has(tone)) tone = TONE_CYCLE.find((t) => !usedTones.has(t)) ?? TONE_CYCLE[index % TONE_CYCLE.length]!;
    usedTones.add(tone);
    return { ...section, tone };
  });
  // Tests, docs, config and other supporting files join the app folder they
  // live in; the ones at the top of the repository sit together at the end.
  const loose: string[] = [];
  for (const node of architecture.nodes) {
    if (!node.support) continue;
    const folder = supportFolder(node);
    const home = folder
      ? appSections.find((s) => s.folder === `${folder}/`) ?? appSections.find((s) => s.folder && `${folder}/`.startsWith(s.folder))
      : undefined;
    if (home) home.nodeIds.push(node.id);
    else loose.push(node.id);
  }
  if (loose.length) appSections.push({ id: "support", title: "Project files", folder: null, tone: "slate", nodeIds: loose });
  return appSections;
}

const STRENGTH: Relationship[] = ["calls", "queries", "authenticates", "integrates", "renders", "uses", "defines", "shares-data", "imports"];

/** How central a part is: its connections count most, then entry points and size. */
export function importance(node: ArchitectureNode, degree: number): number {
  const entry = node.type === "page" || node.type === "api" ? 2 : 0;
  const store = node.type === "database" || node.type === "auth" ? 1.5 : 0;
  return degree * 2 + entry + store + Math.log2(1 + node.fileCount);
}

export function buildOverview(
  architecture: Architecture,
  options: {
    /** Sections showing every part, not just the main ones. */
    openSections?: ReadonlySet<string>;
    /** Show every part everywhere (used while Watch it grow plays). */
    showAll?: boolean;
    /** Only this section and the parts it connects to. */
    focusSection?: string | null;
  } = {},
): Overview {
  const sections = sectionsFor(architecture);
  const sectionOf = new Map<string, string>();
  for (const section of sections) for (const id of section.nodeIds) sectionOf.set(id, section.id);
  const byId = new Map(architecture.nodes.map((n) => [n.id, n]));
  const degree = new Map<string, number>();
  for (const edge of architecture.edges) {
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
  }
  // Supporting boxes (tests, docs, config) come after the app's own parts.
  const score = (id: string) => importance(byId.get(id)!, degree.get(id) ?? 0) - (byId.get(id)!.support ? 1000 : 0);

  // In a focused section, the parts it connects to stay for context.
  let included: Set<string> | null = null;
  if (options.focusSection) {
    const own = new Set(sections.find((s) => s.id === options.focusSection)?.nodeIds ?? []);
    included = new Set(own);
    for (const edge of architecture.edges) {
      if (own.has(edge.source)) included.add(edge.target);
      if (own.has(edge.target)) included.add(edge.source);
    }
  }

  const shown = sections
    .map((section) => ({ section, ids: section.nodeIds.filter((id) => !included || included.has(id)) }))
    .filter((entry) => entry.ids.length > 0);

  // How many parts each section may show, so the whole map stays readable.
  const perSection = Math.max(3, Math.min(PARTS_PER_SECTION, Math.floor(OVERVIEW_BUDGET / Math.max(1, shown.length))));
  const displayOf = new Map<string, string>();
  const nodes: OverviewNode[] = [];
  for (const { section, ids } of shown) {
    const open = options.showAll || options.openSections?.has(section.id) || options.focusSection === section.id;
    const ranked = [...ids].sort((a, b) => score(b) - score(a) || byId.get(a)!.name.localeCompare(byId.get(b)!.name));
    // Folding only one part would save nothing.
    const keep = open || ranked.length <= perSection + 1 ? ranked : ranked.slice(0, perSection);
    const folded = ranked.filter((id) => !keep.includes(id));
    for (const id of keep) displayOf.set(id, id);
    // Keep the section's reading order: what users see first.
    keep.sort((a, b) => (LAYER_RANK.get(byId.get(a)!.layer)! - LAYER_RANK.get(byId.get(b)!.layer)!) || score(b) - score(a));
    for (const id of keep) nodes.push({ kind: "part", id, node: byId.get(id)!, sectionId: section.id, key: false });
    if (folded.length) {
      const moreId = `more:${section.id}`;
      for (const id of folded) displayOf.set(id, moreId);
      nodes.push({ kind: "more", id: moreId, sectionId: section.id, members: folded.map((id) => byId.get(id)!) });
    }
  }
  for (const node of architecture.nodes) {
    if (node.layer !== "external" || (included && !included.has(node.id))) continue;
    displayOf.set(node.id, node.id);
    nodes.push({ kind: "part", id: node.id, node, sectionId: null, key: false });
  }

  // The few most connected parts stand out.
  const parts = nodes.filter(
    (n): n is Extract<OverviewNode, { kind: "part" }> => n.kind === "part" && n.node.layer !== "external" && !n.node.support,
  );
  const keyIds = new Set(
    [...parts]
      .sort((a, b) => score(b.id) - score(a.id))
      .slice(0, Math.max(1, Math.round(parts.length / 8)))
      .filter((p) => (degree.get(p.id) ?? 0) >= 3)
      .map((p) => p.id),
  );
  for (const node of nodes) if (node.kind === "part" && keyIds.has(node.id)) node.key = true;

  // One arrow per pair of boxes, standing for every connection between them.
  const merged = new Map<string, OverviewEdge>();
  for (const edge of architecture.edges) {
    const source = displayOf.get(edge.source);
    const target = displayOf.get(edge.target);
    if (!source || !target || source === target) continue;
    const id = `${source}->${target}`;
    const current = merged.get(id);
    if (!current) {
      merged.set(id, { id, source, target, relationship: edge.relationship, label: "", count: 1, dashed: false, edges: [edge], primary: false });
    } else {
      current.count += 1;
      current.edges.push(edge);
      if (STRENGTH.indexOf(edge.relationship) < STRENGTH.indexOf(current.relationship)) current.relationship = edge.relationship;
    }
  }
  const edges = [...merged.values()].map((edge) => {
    const strongest = edge.edges.find((e) => e.relationship === edge.relationship)!;
    const allSoft = edge.edges.every((e) => e.relationship === "imports" || e.relationship === "shares-data" || e.inferred);
    return { ...edge, label: shortLabel(edge.count === 1 ? edgeText(strongest) : verbFor(edge.relationship)), dashed: allSoft };
  });
  markPrimary(edges, nodes.map((n) => n.id));
  return { sections: shown.map(({ section, ids }) => ({ ...section, nodeIds: ids })), nodes, edges };
}

/** Most main arrows in an overview. */
export const MAX_PRIMARY_EDGES = 28;
/** Most main arrows touching one box. */
export const MAX_ARROWS_PER_BOX = 6;

/**
 * Picks the main arrows: every real call, render, query or shared file, then,
 * for any box left without an arrow, its strongest helper import, so nothing
 * floats unexplained. Past the limit, the arrows standing for the most
 * connections win.
 */
function markPrimary(edges: OverviewEdge[], nodeIds: string[]): void {
  // A "+N more" box is a summary, not a part: arrows to it would make it a hub.
  const isMore = (id: string) => id.startsWith("more:");
  const strong = edges.filter((e) => e.relationship !== "imports" && !isMore(e.source) && !isMore(e.target));
  const ranked = [...strong].sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
  const chosen = new Set<string>();
  const perNode = new Map<string, number>();
  for (const edge of ranked) {
    if (chosen.size >= MAX_PRIMARY_EDGES) break;
    // No box gets so many arrows that it turns into a hub.
    if ((perNode.get(edge.source) ?? 0) >= MAX_ARROWS_PER_BOX || (perNode.get(edge.target) ?? 0) >= MAX_ARROWS_PER_BOX) continue;
    chosen.add(edge.id);
    perNode.set(edge.source, (perNode.get(edge.source) ?? 0) + 1);
    perNode.set(edge.target, (perNode.get(edge.target) ?? 0) + 1);
  }
  const linked = new Set<string>();
  for (const e of edges) if (chosen.has(e.id)) linked.add(e.source).add(e.target);
  // Strong arrows first, then helper imports, so outside services keep theirs.
  const fallback = [...edges].sort(
    (a, b) => Number(a.relationship === "imports") - Number(b.relationship === "imports") || b.count - a.count || a.id.localeCompare(b.id),
  );
  for (const id of nodeIds) {
    if (linked.has(id)) continue;
    // A summary box joins through a real part, never another summary box.
    const best = fallback.find((e) => (e.source === id || e.target === id) && !(isMore(e.source) && isMore(e.target)));
    if (!best) continue;
    chosen.add(best.id);
    linked.add(best.source).add(best.target);
  }
  for (const e of edges) e.primary = chosen.has(e.id);
}

function verbFor(relationship: Relationship): string {
  switch (relationship) {
    case "imports":
      return "uses";
    case "shares-data":
      return "shares files";
    default:
      return relationship;
  }
}

/** Arrow labels stay one to three words, like GitDiagram's. */
export function shortLabel(text: string): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length <= 22) return cleaned;
  const words = cleaned.split(" ");
  let out = "";
  for (const word of words) {
    if ((out ? `${out} ${word}` : word).length > 20) break;
    out = out ? `${out} ${word}` : word;
  }
  return out ? `${out}…` : `${cleaned.slice(0, 20)}…`;
}
