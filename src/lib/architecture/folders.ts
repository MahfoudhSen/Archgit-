import { supportFolder } from "./all-files";
import type { Architecture } from "./types";

/**
 * The repository as its folders, for the Folders view: every folder that holds
 * files is one box listing each of its files, and every import from one file to
 * another is kept, so the map can show exactly which file uses which.
 *
 * Folders are sorted into five lanes that are always there: Frontend, API,
 * Backend, External services and Docs & setup. A folder goes to the lane most
 * of its files belong to, judged from the part of the app each file is in.
 */

export type FolderBox = {
  /** "dir:backend/app/api"; "dir:" for files at the top of the repository. */
  id: string;
  dir: string;
  files: string[];
  sectionId: string;
};

export type LaneId = "frontend" | "api" | "backend" | "external" | "docs";
export const LANE_ORDER: LaneId[] = ["frontend", "api", "backend", "external", "docs"];
export const LANE_TITLES: Record<LaneId, string> = {
  frontend: "Frontend",
  api: "API",
  backend: "Backend",
  external: "External services",
  docs: "Docs & setup",
};
const laneId = (lane: LaneId) => `lane:${lane}`;

/** A service outside the repository that the code talks to: a database, Stripe, an email sender. */
export type ServiceBox = { id: string; name: string; description: string; store: boolean };
export const SERVICE_PREFIX = "ext:";

export type FolderSection = { id: string; title: string; lane: LaneId; folderIds: string[]; serviceIds: string[] };

export type FolderEdge = { id: string; source: string; target: string; count: number };

export type FolderGraph = {
  folders: FolderBox[];
  services: ServiceBox[];
  sections: FolderSection[];
  /** Files each file imports, and files that import each file. */
  imports: Map<string, string[]>;
  usedBy: Map<string, string[]>;
  /** One arrow per pair of folders, counting the file imports behind it. */
  edges: FolderEdge[];
  /** False for maps made before file-to-file imports were kept: arrows then come from the parts. */
  exact: boolean;
  fileCount: number;
};

export const DIR_PREFIX = "dir:";

export const dirOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
export const folderIdOf = (path: string) => `${DIR_PREFIX}${dirOf(path)}`;


export function buildFolderGraph(architecture: Architecture): FolderGraph {
  const files = architecture.repoFiles ?? [...new Set(architecture.nodes.filter((n) => n.layer !== "external").flatMap((n) => n.files))].sort();

  const byDir = new Map<string, string[]>();
  for (const file of files) {
    const dir = dirOf(file);
    byDir.set(dir, [...(byDir.get(dir) ?? []), file]);
  }

  // Each file's role, from the part of the app it belongs to: frontend, API,
  // backend (data included), or docs and setup for project-wide files.
  const roleOf = new Map<string, LaneId>();
  for (const node of architecture.nodes) {
    if (node.layer === "external") continue;
    let role: LaneId;
    if (!node.support) role = node.layer === "frontend" ? "frontend" : node.layer === "api" ? "api" : "backend";
    else if (node.id.slice(node.id.indexOf(":") + 1).startsWith("docs")) role = "docs";
    else if (supportFolder(node)) role = node.layer === "frontend" ? "frontend" : node.layer === "api" ? "api" : "backend";
    else role = "docs";
    for (const file of node.files) if (!roleOf.has(file)) roleOf.set(file, role);
  }
  const laneOf = (list: string[]): LaneId => {
    const counts = new Map<LaneId, number>();
    for (const file of list) {
      const role = roleOf.get(file) ?? "docs";
      counts.set(role, (counts.get(role) ?? 0) + 1);
    }
    return [...counts].sort((x, y) => y[1] - x[1] || LANE_ORDER.indexOf(x[0]) - LANE_ORDER.indexOf(y[0]))[0]?.[0] ?? "docs";
  };

  const folders: FolderBox[] = [...byDir]
    .sort((x, y) => x[0].localeCompare(y[0]))
    .map(([dir, list]) => ({ id: `${DIR_PREFIX}${dir}`, dir, files: [...list].sort((x, y) => x.localeCompare(y)), sectionId: laneId(laneOf(list)) }));

  // Outside services the code talks to, in their own lane.
  const services: ServiceBox[] = architecture.nodes
    .filter((n) => n.layer === "external")
    .map((n) => ({ id: `${SERVICE_PREFIX}${n.id}`, name: n.name, description: n.description, store: n.type === "database" }));

  // The five lanes are always there, in the order a request travels.
  const sections: FolderSection[] = LANE_ORDER.map((lane) => ({
    id: laneId(lane),
    title: LANE_TITLES[lane],
    lane,
    folderIds: folders.filter((f) => f.sectionId === laneId(lane)).map((f) => f.id),
    serviceIds: lane === "external" ? services.map((x) => x.id) : [],
  }));

  // File-to-file imports.
  const imports = new Map<string, string[]>();
  const usedBy = new Map<string, string[]>();
  const repoFiles = architecture.repoFiles ?? [];
  const exact = Boolean(architecture.fileLinks?.length && repoFiles.length);
  if (exact) {
    for (const [from, to] of architecture.fileLinks!) {
      const a = repoFiles[from];
      const b = repoFiles[to];
      if (!a || !b || a === b) continue;
      imports.set(a, [...(imports.get(a) ?? []), b]);
      usedBy.set(b, [...(usedBy.get(b) ?? []), a]);
    }
  }

  // Folder arrows: from the file imports, or for older maps from the parts' connections.
  const weights = new Map<string, FolderEdge>();
  const link = (source: string, target: string, count = 1) => {
    if (source === target) return;
    const id = `${source}->${target}`;
    const edge = weights.get(id) ?? { id, source, target, count: 0 };
    edge.count += count;
    weights.set(id, edge);
  };
  if (exact) {
    for (const [file, targets] of imports) for (const target of targets) link(folderIdOf(file), folderIdOf(target));
  } else {
    const mainFolder = (nodeFiles: string[]) => {
      const counts = new Map<string, number>();
      for (const file of nodeFiles) counts.set(folderIdOf(file), (counts.get(folderIdOf(file)) ?? 0) + 1);
      return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
    };
    const byId = new Map(architecture.nodes.map((n) => [n.id, n]));
    for (const edge of architecture.edges) {
      const source = byId.get(edge.source);
      const target = byId.get(edge.target);
      if (!source?.files.length || !target?.files.length) continue;
      const a = mainFolder(source.files);
      const b = mainFolder(target.files);
      if (a && b) link(a, b, edge.weight ?? 1);
    }
  }

  // Arrows from the folders to the outside services they use.
  {
    const byId = new Map(architecture.nodes.map((n) => [n.id, n]));
    for (const edge of architecture.edges) {
      const target = byId.get(edge.target);
      const source = byId.get(edge.source);
      if (target?.layer !== "external" || !source?.files.length) continue;
      const counts = new Map<string, number>();
      for (const file of source.files) counts.set(folderIdOf(file), (counts.get(folderIdOf(file)) ?? 0) + 1);
      const from = [...counts].sort((x, y) => y[1] - x[1])[0]?.[0];
      if (from) link(from, `${SERVICE_PREFIX}${target.id}`, edge.weight ?? 1);
    }
  }

  return { folders, services, sections, imports, usedBy, edges: [...weights.values()], exact, fileCount: files.length };
}
