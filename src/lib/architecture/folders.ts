import type { Architecture } from "./types";

/**
 * The repository as its folders, for the Folders view: every folder that holds
 * files is one box listing each of its files, and every import from one file to
 * another is kept, so the map can show exactly which file uses which.
 *
 * Folders are grouped into sections by their top folder (backend/, frontend/).
 * Dot folders (.github), files at the top and small top folders sit together in
 * "Project files". When one folder holds nearly everything (src/), its own
 * subfolders become the sections instead.
 */

export type FolderBox = {
  /** "dir:backend/app/api"; "dir:" for files at the top of the repository. */
  id: string;
  dir: string;
  files: string[];
  sectionId: string;
};

export type FolderSection = { id: string; title: string; folderIds: string[] };

export type FolderEdge = { id: string; source: string; target: string; count: number };

export type FolderGraph = {
  folders: FolderBox[];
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
const PROJECT_FILES = "Project files";

export const dirOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
export const folderIdOf = (path: string) => `${DIR_PREFIX}${dirOf(path)}`;

/** "backend" → "Backend"; deeper sections keep their path ("src/components"). */
const titleOf = (key: string) => (key.includes("/") ? `${key}/` : key.charAt(0).toUpperCase() + key.slice(1));

export function buildFolderGraph(architecture: Architecture): FolderGraph {
  const files = architecture.repoFiles ?? [...new Set(architecture.nodes.filter((n) => n.layer !== "external").flatMap((n) => n.files))].sort();

  const byDir = new Map<string, string[]>();
  for (const file of files) {
    const dir = dirOf(file);
    byDir.set(dir, [...(byDir.get(dir) ?? []), file]);
  }

  // Sections.
  const top = (dir: string) => (!dir || dir.startsWith(".") ? "" : dir.split("/")[0]!);
  const perTop = new Map<string, number>();
  for (const dir of byDir.keys()) perTop.set(top(dir), (perTop.get(top(dir)) ?? 0) + 1);
  const [mainTop, mainCount] = [...perTop].filter(([t]) => t).sort((a, b) => b[1] - a[1])[0] ?? ["", 0];
  const deep = mainTop !== "" && mainCount >= byDir.size * 0.8 && byDir.size > 4;
  const sectionKey = (dir: string): string => {
    const first = top(dir);
    if (!first) return "";
    if (deep && first === mainTop) {
      const second = dir.split("/")[1];
      return second ? `${first}/${second}` : first;
    }
    return first;
  };
  const perSection = new Map<string, number>();
  for (const dir of byDir.keys()) perSection.set(sectionKey(dir), (perSection.get(sectionKey(dir)) ?? 0) + 1);
  // A section of one small folder (img/, scripts/) joins Project files.
  const sectionOf = (dir: string) => {
    const key = sectionKey(dir);
    return key && ((perSection.get(key) ?? 0) > 1 || (byDir.get(dir)?.length ?? 0) > 6) ? key : "";
  };

  const folders: FolderBox[] = [...byDir]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([dir, list]) => ({ id: `${DIR_PREFIX}${dir}`, dir, files: [...list].sort((a, b) => a.localeCompare(b)), sectionId: `section:${sectionOf(dir)}` }));

  const sectionMap = new Map<string, FolderSection>();
  for (const folder of folders) {
    const key = folder.sectionId.slice("section:".length);
    const section = sectionMap.get(folder.sectionId) ?? { id: folder.sectionId, title: key ? titleOf(key) : PROJECT_FILES, folderIds: [] };
    section.folderIds.push(folder.id);
    sectionMap.set(folder.sectionId, section);
  }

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

  // Sections in reading order: the ones that use others first, Project files last.
  const sections = [...sectionMap.values()];
  const sectionOfFolder = new Map(folders.map((f) => [f.id, f.sectionId]));
  const outward = new Map<string, number>();
  for (const edge of weights.values()) {
    const a = sectionOfFolder.get(edge.source);
    const b = sectionOfFolder.get(edge.target);
    if (!a || !b || a === b) continue;
    outward.set(a, (outward.get(a) ?? 0) + edge.count);
    outward.set(b, (outward.get(b) ?? 0) - edge.count);
  }
  sections.sort((a, b) => {
    const projectA = a.title === PROJECT_FILES ? 1 : 0;
    const projectB = b.title === PROJECT_FILES ? 1 : 0;
    return projectA - projectB || (outward.get(b.id) ?? 0) - (outward.get(a.id) ?? 0) || a.title.localeCompare(b.title);
  });

  return { folders, sections, imports, usedBy, edges: [...weights.values()], exact, fileCount: files.length };
}
