import type { Architecture, ArchitectureEdge, ArchitectureNode, LayerId, NodeType } from "./types";

/**
 * The repository as its folders: one box per folder holding its files, and an
 * arrow wherever code in one folder uses code in another. It is drawn with the
 * same map as the app's parts, so sections, the file tree and the side panel
 * all work the same way.
 *
 * Big repositories have hundreds of folders, so the deepest, smallest ones fold
 * into their parent folder until the map has at most `budget` boxes.
 */

export const FOLDER_BUDGET = 60;
export const FOLDER_PREFIX = "dir:";

/** "backend" → "Backend", "src/components" → "src/components". */
const humanize = (folder: string) => (folder.includes("/") ? folder : folder.charAt(0).toUpperCase() + folder.slice(1));

const depthOf = (dir: string) => (dir ? dir.split("/").length : 0);
const parentOf = (dir: string) => (dir.includes("/") ? dir.slice(0, dir.lastIndexOf("/")) : "");
const dirOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

/** Groups files into folders, folding the deepest and smallest into their parents until few enough remain. */
export function folderUnits(files: string[], budget = FOLDER_BUDGET): Map<string, string[]> {
  const units = new Map<string, string[]>();
  for (const file of files) {
    const dir = dirOf(file);
    units.set(dir, [...(units.get(dir) ?? []), file]);
  }
  while (units.size > budget) {
    let pick: string | null = null;
    for (const [dir, list] of units) {
      if (!dir) continue;
      if (
        pick === null ||
        depthOf(dir) > depthOf(pick) ||
        (depthOf(dir) === depthOf(pick) && (list.length < units.get(pick)!.length || (list.length === units.get(pick)!.length && dir < pick)))
      ) {
        pick = dir;
      }
    }
    if (pick === null) break;
    const parent = parentOf(pick);
    units.set(parent, [...(units.get(parent) ?? []), ...units.get(pick)!]);
    units.delete(pick);
  }
  return units;
}

const most = <T,>(counts: Map<T, number>): T | undefined => [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];

export function folderArchitecture(architecture: Architecture, budget = FOLDER_BUDGET): Architecture {
  const files = architecture.repoFiles ?? [...new Set(architecture.nodes.filter((n) => n.layer !== "external").flatMap((n) => n.files))].sort();
  const units = folderUnits(files, budget);

  const unitOf = new Map<string, string>();
  for (const [dir, list] of units) for (const file of list) unitOf.set(file, `${FOLDER_PREFIX}${dir}`);

  // What each folder mostly is, from the parts its files belong to.
  const partOf = new Map<string, ArchitectureNode>();
  for (const node of architecture.nodes) for (const file of node.files) if (!partOf.has(file)) partOf.set(file, node);

  // Sections are the top folders (backend/, frontend/…). Dot folders and files
  // at the top sit together. If one folder holds nearly everything (src/), its
  // own subfolders become the sections instead.
  const top = (dir: string) => (!dir || dir.startsWith(".") ? "" : dir.split("/")[0]!);
  const tops = new Map<string, number>();
  for (const dir of units.keys()) tops.set(top(dir), (tops.get(top(dir)) ?? 0) + 1);
  const [mainTop, mainCount] = [...tops].filter(([t]) => t).sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  const deep = mainTop !== "" && mainCount >= units.size * 0.8;
  const groupOf = (dir: string) => {
    const first = top(dir);
    // A top folder with a single box (img/, scripts/) is too small for a section of its own.
    if (!first || (tops.get(first) ?? 0) < 2) return "Project files";
    const second = dir.split("/")[1];
    if (deep && first === mainTop && second) return humanize(`${first}/${second}`);
    return humanize(first);
  };

  const nodes: ArchitectureNode[] = [...units]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([dir, list]) => {
      const layers = new Map<LayerId, number>();
      const types = new Map<NodeType, number>();
      const parts = new Map<string, number>();
      for (const file of list) {
        const part = partOf.get(file);
        if (!part || part.support) continue;
        layers.set(part.layer, (layers.get(part.layer) ?? 0) + 1);
        types.set(part.type, (types.get(part.type) ?? 0) + 1);
        parts.set(part.name, (parts.get(part.name) ?? 0) + 1);
      }
      const names = [...parts].sort((a, b) => b[1] - a[1]).map(([name]) => name);
      const where = dir ? `${dir}/` : "the top of the repository";
      const holds = names.length ? ` Part of ${names.slice(0, 3).join(", ")}${names.length > 3 ? " and more" : ""}.` : "";
      return {
        id: `${FOLDER_PREFIX}${dir}`,
        name: dir ? `${dir.slice(dir.lastIndexOf("/") + 1)}/` : "Top level",
        type: most(types) ?? "utility",
        layer: most(layers) ?? "backend",
        description: `${list.length} file${list.length === 1 ? "" : "s"} in ${where}.${holds}`,
        files: [...list].sort(),
        fileCount: list.length,
        concepts: [],
        group: groupOf(dir),
      };
    });

  // Arrows: from the real file-to-file links when the map has them, otherwise
  // from the connections between parts, each drawn between their main folders.
  const weights = new Map<string, { source: string; target: string; weight: number }>();
  const link = (source: string | undefined, target: string | undefined, weight = 1) => {
    if (!source || !target || source === target) return;
    const id = `${source}->${target}`;
    const edge = weights.get(id) ?? { source, target, weight: 0 };
    edge.weight += weight;
    weights.set(id, edge);
  };
  const repoFiles = architecture.repoFiles ?? [];
  if (architecture.fileLinks?.length && repoFiles.length) {
    for (const [from, to] of architecture.fileLinks) link(unitOf.get(repoFiles[from] ?? ""), unitOf.get(repoFiles[to] ?? ""));
  } else {
    const mainUnit = (node: ArchitectureNode) => {
      const counts = new Map<string, number>();
      for (const file of node.files) {
        const unit = unitOf.get(file);
        if (unit) counts.set(unit, (counts.get(unit) ?? 0) + 1);
      }
      return most(counts);
    };
    const byId = new Map(architecture.nodes.map((n) => [n.id, n]));
    for (const edge of architecture.edges) {
      const source = byId.get(edge.source);
      const target = byId.get(edge.target);
      if (!source || !target || source.layer === "external" || target.layer === "external") continue;
      link(mainUnit(source), mainUnit(target), edge.weight);
    }
  }

  // Outside services stay, joined to the folders that use them.
  const externals = architecture.nodes.filter((n) => n.layer === "external");
  const externalIds = new Set(externals.map((n) => n.id));
  const byId = new Map(architecture.nodes.map((n) => [n.id, n]));
  for (const edge of architecture.edges) {
    if (!externalIds.has(edge.target)) continue;
    const source = byId.get(edge.source);
    if (!source) continue;
    const counts = new Map<string, number>();
    for (const file of source.files) {
      const unit = unitOf.get(file);
      if (unit) counts.set(unit, (counts.get(unit) ?? 0) + 1);
    }
    link(most(counts), edge.target, edge.weight);
  }

  const edges: ArchitectureEdge[] = [...weights.values()].map(({ source, target, weight }) => ({
    id: `${source}->${target}`,
    source,
    target,
    relationship: externalIds.has(target) ? "integrates" : "uses",
    weight,
    label: externalIds.has(target) ? "connects to" : weight === 1 ? "imports" : `imports ×${weight}`,
  }));

  return { ...architecture, nodes: [...nodes, ...externals.map((n) => ({ ...n, files: [] }))], edges };
}
