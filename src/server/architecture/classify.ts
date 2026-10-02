import type { LayerId, NodeType } from "@/lib/architecture/types";

/**
 * Decides which architecture component a file belongs to (spec 20). Rules
 * follow the conventions of common frameworks first (Next.js, SvelteKit,
 * Django, Spring...), then folder names, then a folder-based fallback.
 */

export type Classification = {
  /** Stable component id; files with the same key form one node. */
  key: string;
  type: NodeType;
  layer: LayerId;
  /** Human resource name ("Users", "Dashboard"), or "" for app-wide groups. */
  resource: string;
  /** Route the file serves, for pages and endpoints that have one. */
  route?: string;
  /** True for files that define a route (page.tsx, route.ts...), used for naming. */
  entry?: boolean;
};

export type ClassifyContext = { frameworks: Set<string> };

const FRONTEND_EXT = /\.(tsx|jsx|vue|svelte|astro)$/;
const CODE_EXT = /\.(m|c)?(j|t)sx?$|\.(vue|svelte|astro|py|go|java|kt|kts|scala|rb|php|cs|rs|dart|ex|exs)$/;

const SKIP_SEGMENTS = new Set([
  "__tests__",
  "__mocks__",
  "test",
  "tests",
  "spec",
  "specs",
  "e2e",
  "cypress",
  "playwright",
  "fixtures",
  "mocks",
  "stories",
  "storybook",
  ".storybook",
  "docs",
  "examples",
  "example",
  "scripts",
  "public",
  "static",
  "assets",
  ".github",
  ".husky",
  ".vscode",
]);

const GENERIC_NAMES = new Set(["index", "main", "base", "app", "mod", "init", "__init__", "default", "common", "core", "root", ""]);

const API_DIRS = new Set(["routes", "router", "routers", "controllers", "controller", "handlers", "handler", "endpoints", "resolvers", "api", "rest", "graphql"]);
const SERVICE_DIRS = new Set(["services", "service", "usecases", "use-cases", "use_cases", "domain", "application", "business", "logic"]);
const MODEL_DIRS = new Set(["models", "model", "entities", "entity", "schemas", "schema", "dto", "dtos"]);
const DATA_ACCESS_DIRS = new Set(["repositories", "repository", "repos", "dao", "daos", "persistence", "queries", "db", "database", "data"]);
const DB_CLIENT_NAMES = /^(db|database|prisma|drizzle|knex|mongo|mongoose|supabase|firebase|sequelize|typeorm|data-source|datasource)$/;
const COMPONENT_DIRS = new Set(["components", "component", "ui", "widgets", "elements", "layouts"]);
const STATE_DIRS = new Set(["store", "stores", "redux", "context", "contexts", "state", "slices", "atoms", "providers"]);
const WORKER_DIRS = new Set(["jobs", "workers", "worker", "queues", "queue", "cron", "tasks", "consumers"]);
const UTILITY_DIRS = new Set(["lib", "libs", "utils", "util", "helpers", "helper", "common", "shared", "pkg", "internal", "config", "constants", "types", "core"]);
const AUTH_WORD = /(^|[^a-z])(auth|authentication|authorization|login|signin|sign-in|signup|sign-up|session|sessions|passport|jwt|oauth|security|permissions?)([^a-z]|$)/;

const SUFFIXES =
  /([._-]?)(controller|controllers|service|services|routes|route|router|routers|handler|handlers|resolver|resolvers|repository|repositories|repo|model|models|resource|views|view|serializer|serializers|urls|api|entity|dto|schema|impl)$/i;

const WORD_CASE: Record<string, string> = {
  ai: "AI",
  api: "API",
  ui: "UI",
  ux: "UX",
  db: "DB",
  sql: "SQL",
  github: "GitHub",
  gitlab: "GitLab",
  oauth: "OAuth",
  jwt: "JWT",
  graphql: "GraphQL",
  openai: "OpenAI",
  llm: "LLM",
  sms: "SMS",
  pdf: "PDF",
  url: "URL",
  id: "ID",
};

export function humanize(value: string): string {
  const words = value
    .replace(/\[\.{3}(\w+)\]|\[(\w+)\]/g, "$1$2")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\-.]+/g, " ")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => WORD_CASE[word] ?? word);
  if (!words.length) return "";
  const first = words[0]!;
  words[0] = first[0]!.toUpperCase() + first.slice(1);
  return words.join(" ");
}

/** "(auth)" -> "auth": the name of the innermost route group, if any. */
function routeGroup(segments: string[]): string {
  for (let i = segments.length - 1; i >= 0; i--) {
    const match = segments[i]!.match(/^\((.+)\)$/);
    if (match) return match[1]!;
  }
  return "";
}

function stripSuffix(name: string): string {
  let previous = "";
  let current = name;
  while (current !== previous) {
    previous = current;
    current = current.replace(SUFFIXES, "");
  }
  return current;
}

function basename(path: string): string {
  const file = path.split("/").pop() ?? "";
  return file.replace(/\.[^.]+$/, "").replace(/\.(server|client|page|layout)$/, "");
}

function resourceFrom(path: string, markerDirs: Set<string>): string {
  const segments = path.split("/");
  const base = stripSuffix(basename(path));
  if (!GENERIC_NAMES.has(base.toLowerCase())) return humanize(base);
  // index.ts / views.py: name it after the folder unless that is the marker folder itself.
  for (let i = segments.length - 2; i >= 0; i--) {
    const dir = segments[i]!;
    if (markerDirs.has(dir.toLowerCase()) || dir === "src") break;
    const stripped = stripSuffix(dir);
    if (!GENERIC_NAMES.has(stripped.toLowerCase())) return humanize(stripped);
  }
  return "";
}

function slug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "app"
  );
}

/** Route segments of a file-system router, without groups, slots or private folders. */
function routeSegments(segments: string[]): string[] {
  return segments.filter((s) => !/^\(.*\)$/.test(s) && !s.startsWith("@") && !s.startsWith("_"));
}

function firstStatic(segments: string[]): string {
  return segments.find((s) => !s.startsWith("[") && !s.startsWith(":") && !s.startsWith("$")) ?? "";
}

function routePath(segments: string[]): string {
  return "/" + segments.join("/");
}

function page(resource: string, route: string, entry: boolean): Classification {
  return { key: `page:${slug(resource || "home")}`, type: "page", layer: "frontend", resource: resource || "Home", route, entry };
}

function api(resource: string, route?: string, entry = true): Classification {
  return { key: `api:${slug(resource)}`, type: "api", layer: "api", resource, route, entry };
}

export function classifyFile(path: string, context: ClassifyContext): Classification | null {
  const segments = path.split("/");
  const lower = segments.map((s) => s.toLowerCase());
  const dirs = lower.slice(0, -1);
  const file = lower[lower.length - 1]!;
  const base = basename(path);
  const baseLower = base.toLowerCase();

  if (dirs.some((d) => SKIP_SEGMENTS.has(d))) return null;
  if (/\.(test|spec|stories|story|d)\.[^.]+$/.test(file) || /^test_.*\.py$|_test\.(go|py)$/.test(file)) return null;
  if (/(^|\.)config\.[^.]+$|^(\.?eslintrc|prettier|babel|jest|vitest|vite|webpack|rollup|postcss|tailwind|next-env|setup|manage|conftest|gulpfile|gruntfile)\b/.test(file)) {
    return null;
  }

  // Database schema and migrations.
  if (/\.(sql|prisma)$/.test(file) || dirs.some((d) => d === "migrations" || d === "migration" || d === "alembic")) {
    return { key: "data:schema", type: "model", layer: "data", resource: "" };
  }
  if (!CODE_EXT.test(file)) return null;

  // Next.js App Router (also matches other app/ routers using page/route files).
  const appIndex = lower.lastIndexOf("app");
  if (appIndex !== -1 && appIndex < lower.length - 1 && (context.frameworks.has("Next.js") || /^(page|route)\.(t|j)sx?$/.test(file))) {
    const rawSegs = segments.slice(appIndex + 1, -1);
    const routeSegs = routeSegments(rawSegs);
    const isApi = routeSegs[0]?.toLowerCase() === "api";
    if (/^route\.(t|j)sx?$/.test(file) || isApi) {
      const rest = isApi ? routeSegs.slice(1) : routeSegs;
      return api(humanize(firstStatic(rest)) || "App", routePath(routeSegs), /^route\./.test(file));
    }
    if (/^actions?\.(t|j)sx?$/.test(file) || /^actions?$/.test(dirs[dirs.length - 1] ?? "")) {
      return api(humanize(firstStatic(routeSegs) || routeGroup(rawSegs)) || "App", undefined, true);
    }
    const isEntry = /^(page|layout|template|loading|error|not-found|default|global-error)\.(t|j)sx?$/.test(file);
    // Root layouts, loading and error screens are shared by every page.
    if (!firstStatic(routeSegs) && !/^page\./.test(file) && isEntry) {
      return { key: "page:shell", type: "page", layer: "frontend", resource: "App shell", route: "/" };
    }
    if (isEntry || !/(^|\/)(components|lib|utils|hooks)\//.test(segments.slice(appIndex + 1).join("/"))) {
      return page(humanize(firstStatic(routeSegs)), routePath(routeSegs), /^page\./.test(file));
    }
  }

  // Next.js / Nuxt pages router.
  const pagesIndex = lower.lastIndexOf("pages");
  if (pagesIndex !== -1 && (FRONTEND_EXT.test(file) || /\.(t|j)s$/.test(file))) {
    const routeSegs = routeSegments(segments.slice(pagesIndex + 1)).map((s) => s.replace(/\.[^.]+$/, ""));
    if (routeSegs[0]?.toLowerCase() === "api") {
      return api(humanize(firstStatic(routeSegs.slice(1).filter((s) => s !== "index"))) || "App", routePath(routeSegs));
    }
    const name = firstStatic(routeSegs.filter((s) => s !== "index" && !s.startsWith("_")));
    return page(humanize(name), routePath(routeSegs.filter((s) => s !== "index")), true);
  }

  // SvelteKit / Remix file routes.
  const routesIndex = lower.lastIndexOf("routes");
  if (routesIndex !== -1 && (context.frameworks.has("SvelteKit") || context.frameworks.has("Remix"))) {
    const rest = segments.slice(routesIndex + 1);
    if (context.frameworks.has("Remix")) {
      const name = rest[0]!.replace(/\.[^.]+$/, "").split(".")[0]!;
      return page(humanize(name.replace(/^_index$/, "")), "/" + name, true);
    }
    const routeSegs = routeSegments(rest.slice(0, -1));
    if (/^\+server\./.test(file)) return api(humanize(firstStatic(routeSegs.filter((s) => s !== "api"))) || "App", routePath(routeSegs));
    return page(humanize(firstStatic(routeSegs)), routePath(routeSegs), /^\+page\.svelte$/.test(file));
  }

  // Screens and views as pages in frontend code.
  if (FRONTEND_EXT.test(file) && dirs.some((d) => d === "screens" || d === "views" || d === "pages")) {
    const name = stripSuffix(base.replace(/(Screen|Page|View)$/, ""));
    return page(humanize(GENERIC_NAMES.has(name.toLowerCase()) ? "" : name), "", true);
  }

  // Reusable UI components.
  const componentIndex = dirs.findIndex((d) => COMPONENT_DIRS.has(d));
  if (componentIndex !== -1 && (FRONTEND_EXT.test(file) || /\.(t|j)s$/.test(file))) {
    const sub = dirs[componentIndex + 1];
    const group = dirs[componentIndex] === "ui" ? "ui" : sub && !sub.includes(".") ? sub : "";
    return {
      key: `component:${slug(group || "shared")}`,
      type: "component",
      layer: "frontend",
      resource: group === "ui" ? "UI" : humanize(group),
    };
  }
  if (/\.(vue|svelte|astro)$/.test(file)) {
    return { key: "component:shared", type: "component", layer: "frontend", resource: "" };
  }

  // Client state.
  if (dirs.some((d) => d === "hooks" || d === "composables") || /^use[A-Z]/.test(base)) {
    return { key: "state:hooks", type: "state", layer: "frontend", resource: "Hooks" };
  }
  if (dirs.some((d) => STATE_DIRS.has(d)) && FRONTEND_EXT.test(file)) {
    return { key: "state:store", type: "state", layer: "frontend", resource: "State" };
  }

  // Authentication logic (pages and components matched above stay UI).
  if (AUTH_WORD.test(lower.slice(0, -1).join("/") + "/" + baseLower)) {
    return { key: "auth:core", type: "auth", layer: "backend", resource: "" };
  }

  // Middleware (Next.js middleware/proxy, Express middleware).
  if (/^(middleware|proxy)$/.test(baseLower) && segments.length <= 3) {
    return { key: "service:middleware", type: "service", layer: "backend", resource: "Middleware" };
  }
  if (dirs.some((d) => d === "middleware" || d === "middlewares")) {
    return { key: "service:middleware", type: "service", layer: "backend", resource: "Middleware" };
  }

  // Endpoints: route handlers, controllers, Django views.
  const isPython = file.endsWith(".py");
  if (
    dirs.some((d) => API_DIRS.has(d)) ||
    /(controller|router|routes|handler|resource|resolver)$/i.test(base) ||
    (isPython && /^(views|urls|serializers|api|endpoints)$/.test(baseLower))
  ) {
    const resource = resourceFrom(path, API_DIRS);
    return api(resource || "App");
  }

  // Data access and models.
  if (DB_CLIENT_NAMES.test(baseLower) || dirs.some((d) => DB_CLIENT_NAMES.test(d) && !DATA_ACCESS_DIRS.has(d))) {
    return { key: "data:client", type: "model", layer: "data", resource: "Database client" };
  }
  if (dirs.some((d) => DATA_ACCESS_DIRS.has(d)) || /(repository|repo|dao)$/i.test(base)) {
    return { key: "data:access", type: "model", layer: "data", resource: "Data access" };
  }
  if (dirs.some((d) => MODEL_DIRS.has(d)) || /(entity|model)$/i.test(base) || (isPython && baseLower === "models")) {
    return { key: "data:models", type: "model", layer: "data", resource: "Data models" };
  }

  // Business logic.
  if (dirs.some((d) => SERVICE_DIRS.has(d)) || /service$/i.test(base)) {
    const resource = resourceFrom(path, SERVICE_DIRS);
    return { key: `service:${slug(resource || "core")}`, type: "service", layer: "backend", resource };
  }

  if (dirs.some((d) => WORKER_DIRS.has(d))) {
    return { key: "worker:jobs", type: "worker", layer: "backend", resource: "Background jobs" };
  }

  // Shared code.
  const utilityIndex = dirs.findIndex((d) => UTILITY_DIRS.has(d));
  if (utilityIndex !== -1) {
    const marker = dirs[utilityIndex]!;
    const sub = dirs[utilityIndex + 1];
    const layer: LayerId = FRONTEND_EXT.test(file) ? "frontend" : "backend";
    if (marker === "types") return { key: "utility:types", type: "utility", layer, resource: "Types" };
    if (marker === "config" || marker === "constants") return { key: "utility:config", type: "utility", layer, resource: "Configuration" };
    const resource = sub ? humanize(sub) : marker.startsWith("util") || marker.startsWith("helper") ? "Utilities" : "Shared library";
    return { key: `utility:${slug(resource)}`, type: "utility", layer, resource };
  }

  // Entry points.
  if (/^(main|app|server|index|wsgi|asgi|application|program)$/.test(baseLower) && segments.length <= 3) {
    if (FRONTEND_EXT.test(file)) return page("", "/", false);
    return { key: "service:entry", type: "service", layer: "backend", resource: "App entry" };
  }
  if (dirs[0] === "cmd") return { key: "service:entry", type: "service", layer: "backend", resource: "App entry" };

  // Fallback: the first meaningful folder.
  const folder = dirs.find(
    (d) => !["src", "app", "packages", "apps", "lib", "main", "java", "kotlin", "com", "org", "io", "net", "server", "backend", "srv", "api"].includes(d),
  );
  const resource = humanize(folder ?? "");
  if (FRONTEND_EXT.test(file)) {
    return { key: `component:${slug(resource || "shared")}`, type: "component", layer: "frontend", resource };
  }
  return { key: `service:${slug(resource || "core")}`, type: "service", layer: "backend", resource: resource || "" };
}
