import { MANIFEST_FILES } from "@/server/ingestion/detect";

/**
 * Finds separate projects kept in one repository. A manifest at the root means
 * one project (including monorepos), and so do folders named like the parts of
 * one app, such as frontend/ and backend/.
 */

export type RepoProject = { root: string; name: string };

const APP_PART_FOLDERS = new Set(["frontend", "backend", "client", "server", "web", "api", "app", "ui", "mobile", "admin"]);
const MANIFESTS = new Set<string>(MANIFEST_FILES);

const parentOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
const baseOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const contains = (root: string, path: string) => root === "" || path === root || path.startsWith(`${root}/`);

export function detectProjects(paths: string[]): RepoProject[] {
  const manifestDirs = paths
    .filter((path) => MANIFESTS.has(baseOf(path)) && !path.includes("node_modules/") && !path.includes("vendor/"))
    .map(parentOf);
  if (manifestDirs.includes("")) return [{ root: "", name: "" }];

  // frontend/ and backend/ side by side are one app.
  const partsByParent = new Map<string, number>();
  for (const dir of new Set(manifestDirs)) {
    if (APP_PART_FOLDERS.has(baseOf(dir).toLowerCase())) partsByParent.set(parentOf(dir), (partsByParent.get(parentOf(dir)) ?? 0) + 1);
  }
  const roots = new Set(
    manifestDirs.map((dir) => ((partsByParent.get(parentOf(dir)) ?? 0) >= 2 && APP_PART_FOLDERS.has(baseOf(dir).toLowerCase()) ? parentOf(dir) : dir)),
  );

  const outermost = [...roots].filter((root) => ![...roots].some((other) => other !== root && contains(other, root))).sort();
  return outermost.map((root) => ({ root, name: baseOf(root) }));
}

/** The project a file belongs to, or undefined when it sits outside all of them. */
export function projectOf(path: string, projects: RepoProject[]): RepoProject | undefined {
  return projects.find((project) => contains(project.root, path));
}

export function commonRoot(paths: string[]): string {
  if (!paths.length) return "";
  const first = paths[0]!.split("/");
  let length = first.length;
  for (const path of paths.slice(1)) {
    const parts = path.split("/");
    let i = 0;
    while (i < length && i < parts.length && parts[i] === first[i]) i++;
    length = i;
  }
  return first.slice(0, length).join("/");
}
