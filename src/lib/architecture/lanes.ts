/**
 * Which lane of the Folders view each folder belongs to: Frontend, API,
 * Backend, External services or Docs & setup.
 *
 * The folder's own path is the strongest clue, because it's what the
 * repository's authors chose: anything under frontend/ is frontend, anything
 * under backend/ is backend (or API for its routes), and app/api or pages/api
 * is a Next.js API route. Only when the path says nothing do the parts of the
 * app the folder's files belong to decide, then what kind of files they are
 * (stylesheets, images, docs), and last the folders they import or are
 * imported by.
 */

export type Lane = "frontend" | "api" | "backend" | "docs";

/** What is known about one file. */
export type FileSignal = {
  /** The side of the part it belongs to, when it belongs to one of the app's parts. */
  part?: "frontend" | "api" | "backend";
  /** The kind of a supporting file: tests, docs, assets, content, styles, config… */
  kind?: string;
};

const FRONTEND_TOPS = new Set(["frontend", "front", "front-end", "web", "webapp", "web-app", "client", "ui", "www", "site", "website", "mobile", "dashboard", "admin-ui", "landing"]);
const BACKEND_TOPS = new Set(["backend", "back", "back-end", "server", "api", "services", "service", "worker", "workers", "functions", "lambda", "lambdas", "cmd", "internal"]);
/** Top folders that hold the project's tooling and documentation, not the app. */
const SETUP_TOPS = new Set(["scripts", "script", "tools", "tooling", "bin", "docker", "docs", "doc", "documentation", "img", "imgs", "images", "screenshots", "examples", "benchmarks", "deploy", "deployment", "infra", "terraform", "k8s", "helm", "ops", "ci"]);
/** Top folders whose files the browser loads: they go with the frontend when there is one. */
const SERVED_TOPS = new Set(["public", "static", "assets", "styles", "style", "css", "fonts", "content", "locales", "i18n", "translations"]);
const CONTAINERS = new Set(["packages", "apps", "libs", "modules", "projects"]);
/** Monorepo packages that only configure tools. */
const TOOL_PACKAGE = /(^|[-_.])(config|configs|tsconfig|eslint|prettier|oxlint|biome|lint|tsup|release|tooling|scripts)$/i;
/** API route folders inside a backend. */
const API_SEGMENT = /^(api|apis|routes|routers|endpoints|controllers|handlers|views|resolvers|graphql|trpc|rpc|rest)$/i;
const TEST_SEGMENT = /^(tests?|__tests?__|specs?|e2e|fixtures)$/i;
/** A Next.js-style API route: app/api/… or pages/api/…. */
const NEXT_API = /(^|\/)(app|pages)\/api(\/|$)/i;
/** Files that draw the screen. */
const UI_FILE = /\.(tsx|jsx|vue|svelte|astro|css|scss|sass|less|html?)$/i;

const BY_KIND: Record<string, Lane | "frontend-if-any"> = {
  docs: "docs",
  ci: "docs",
  deploy: "docs",
  config: "docs",
  assets: "frontend-if-any",
  content: "frontend-if-any",
  styles: "frontend-if-any",
};

function most<T>(values: T[]): T | undefined {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** The lane its path alone gives a folder, or null when the path doesn't say. */
export function laneFromPath(dir: string): Lane | null {
  if (!dir) return "docs";
  const parts = dir.split("/");
  const top = parts[0]!.toLowerCase();
  if (top.startsWith(".")) return "docs";
  if (SETUP_TOPS.has(top)) return "docs";
  if (CONTAINERS.has(top) && parts[1] && (TOOL_PACKAGE.test(parts[1]) || parts[1].startsWith("."))) return "docs";
  if (NEXT_API.test(dir)) return "api";
  // The app inside a container (apps/web, packages/server) or at the top.
  const app = CONTAINERS.has(top) && parts[1] ? parts[1].toLowerCase() : top;
  const rest = CONTAINERS.has(top) ? parts.slice(2) : parts.slice(1);
  if (FRONTEND_TOPS.has(app)) return "frontend";
  if (BACKEND_TOPS.has(app)) {
    if (rest.some((s) => TEST_SEGMENT.test(s))) return "backend";
    return app === "api" || rest.some((s) => API_SEGMENT.test(s)) ? "api" : "backend";
  }
  return null;
}

export function folderLanes(
  byDir: ReadonlyMap<string, string[]>,
  signals: ReadonlyMap<string, FileSignal>,
  imports: ReadonlyMap<string, string[]>,
  usedBy: ReadonlyMap<string, string[]>,
): Map<string, Lane> {
  const hasFrontend = [...signals.values()].some((s) => s.part === "frontend");
  const lanes = new Map<string, Lane>();
  const undecided: string[] = [];

  for (const [dir, files] of byDir) {
    const top = dir.split("/")[0]!.toLowerCase();
    // hooks/ is React hooks (useThing.ts) or a project's setup hooks (post_gen_project.py).
    const fromPath = top === "hooks" && !files.some((f) => /\/use[A-Z-][^/]*$/.test(f)) ? "docs" : laneFromPath(dir);
    if (fromPath === "backend" && files.some((f) => signals.get(f)?.part === "api") && most(files.map((f) => signals.get(f)?.part).filter(Boolean)) === "api") {
      lanes.set(dir, "api");
      continue;
    }
    if (fromPath) {
      lanes.set(dir, fromPath);
      continue;
    }
    if (SERVED_TOPS.has(top)) {
      lanes.set(dir, hasFrontend ? "frontend" : "docs");
      continue;
    }
    const part = most(files.map((f) => signals.get(f)?.part).filter((p): p is NonNullable<FileSignal["part"]> => Boolean(p)));
    if (part) {
      // Screens and stylesheets are frontend, whatever part they were put in.
      const ui = files.filter((f) => UI_FILE.test(f)).length > files.length / 2;
      lanes.set(dir, ui && part !== "frontend" ? "frontend" : part);
      continue;
    }
    const kind = most(files.map((f) => signals.get(f)?.kind).filter((k): k is string => Boolean(k)));
    const byKind = kind ? BY_KIND[kind] : undefined;
    if (byKind === "frontend-if-any") lanes.set(dir, hasFrontend ? "frontend" : "docs");
    else if (byKind && byKind !== "docs") lanes.set(dir, byKind);
    else if (byKind === "docs" && !files.some((f) => imports.has(f) || usedBy.has(f))) lanes.set(dir, "docs");
    else undecided.push(dir);
  }

  // Folders nothing else placed take the lane of the folders they import or are imported by.
  for (let pass = 0; pass < 3 && undecided.length; pass++) {
    for (let i = undecided.length - 1; i >= 0; i--) {
      const dir = undecided[i]!;
      const neighbours = byDir.get(dir)!.flatMap((f) => [...(imports.get(f) ?? []), ...(usedBy.get(f) ?? [])]);
      const lane = most(neighbours.map((f) => lanes.get(f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : "")).filter((l): l is Lane => Boolean(l) && l !== "docs"));
      if (!lane) continue;
      lanes.set(dir, lane);
      undecided.splice(i, 1);
    }
  }
  for (const dir of undecided) lanes.set(dir, "docs");

  // A monorepo package stays in one lane: its tests and settings go with its code.
  const packages = new Map<string, string[]>();
  for (const dir of byDir.keys()) {
    const parts = dir.split("/");
    if (!CONTAINERS.has(parts[0]!.toLowerCase()) || !parts[1] || laneFromPath(dir) === "docs") continue;
    const key = `${parts[0]}/${parts[1]}`;
    packages.set(key, [...(packages.get(key) ?? []), dir]);
  }
  for (const dirs of packages.values()) {
    const weights = new Map<Lane, number>();
    for (const dir of dirs) {
      const lane = lanes.get(dir)!;
      if (lane !== "docs") weights.set(lane, (weights.get(lane) ?? 0) + byDir.get(dir)!.length);
    }
    const lane = [...weights].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (lane) for (const dir of dirs) lanes.set(dir, lane);
  }
  return lanes;
}
