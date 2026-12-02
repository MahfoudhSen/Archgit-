import {
  type Architecture,
  type ArchitectureEdge,
  type ArchitectureNode,
  LAYERS,
  MAP_REVISION,
  MAX_FILE_LINKS,
  type NodeType,
  type Relationship,
  repoFileList,
} from "@/lib/architecture/types";
import type { DetectedFramework } from "@/server/ingestion/detect";
import { type Classification, classifyFile, humanize } from "./classify";
import { databaseForOrm, type ExternalService, externalForPackage } from "./externals";
import { extractDataFlows, linkDataFlows, type DataFlows } from "./data-flows";
import { endpoints, exportedNames, importedNames, leadingComment } from "./code-facts";
import { buildDocsMap } from "./docs-map";
import { supportRank } from "@/server/ingestion/plan";
import { extractImports, isParseable } from "./imports";
import { commonRoot, detectProjects, projectOf, type RepoProject } from "./projects";
import { createResolver } from "./resolve";

/**
 * Architecture inference (spec 18, 20): classify files into components,
 * connect components through their imports and API calls, and attach the
 * external services they use. Pure and deterministic, so the same commit
 * always produces the same map and it can be tested without GitHub or AI.
 */

export type BuildInput = {
  files: { path: string }[];
  /** Contents of the files that were read (code, schemas, tsconfig, go.mod). */
  contents: Map<string, string>;
  frameworks: DetectedFramework[];
  commitSha: string | null;
  snapshotId: string | null;
  now?: Date;
  /** Every file in the repository, for the file tree beside the map; defaults to the analyzed files. */
  allPaths?: string[];
  /** Secret files (.env…) left out of allPaths, so the map can say so. */
  hiddenFiles?: number;
};

const MAX_PER_TYPE: Partial<Record<NodeType, number>> = { page: 12, api: 12, service: 12, component: 8, utility: 6, model: 6 };
const MAX_HIGHLIGHTS = 8;
/** Files that usually describe their whole folder. */
const MAIN_FILE = /(^|\/)(page|layout|route|index|main|app|server|mod|__init__|service|client)\.\w+$/;
const MAX_SYMBOLS = 8;
const MAX_FILES_PER_NODE = 400;

type Group = Classification & { files: string[]; entries: number; routes: Set<string>; label?: string };

/** Below this many parts a map says little, so big groups are split by module. */
const MIN_USEFUL_PARTS = 6;
const SPLITTABLE: NodeType[] = ["service", "utility", "model", "api", "component"];
const MODULE_INDEX = /^(index|__init__|mod|main)\.\w+$/;

/**
 * Libraries and small apps often put everything in one folder, which would
 * make a one-box map. When a map would have too few parts, large groups are
 * split into their modules (subfolders, or single files directly inside), so
 * a package like fastapi/ shows routing, security, dependencies and so on.
 */
/**
 * A repository holding separate apps side by side (frontend/ and backend/)
 * keeps each app's code apart: a part whose files span both, like login code
 * on each side, becomes one part per app, so the map never draws the backend
 * depending on frontend code.
 */
function splitByApp(groups: Map<string, Group>, fileGroup: Map<string, string>): void {
  const appOf = (path: string) => (path.includes("/") ? path.split("/")[0]! : null);
  const counts = new Map<string, number>();
  for (const path of fileGroup.keys()) {
    const app = appOf(path);
    if (app) counts.set(app, (counts.get(app) ?? 0) + 1);
  }
  const apps = new Set([...counts].filter(([, count]) => count >= 5).map(([app]) => app));
  if (apps.size < 2) return;
  for (const [key, group] of [...groups]) {
    const byApp = new Map<string, string[]>();
    for (const file of group.files) {
      const app = appOf(file);
      const bucket = app && apps.has(app) ? app : "";
      byApp.set(bucket, [...(byApp.get(bucket) ?? []), file]);
    }
    const named = [...byApp.keys()].filter(Boolean);
    if (named.length < 2) continue;
    groups.delete(key);
    for (const [app, files] of byApp) {
      const appKey = app ? `${key}~${app}` : key;
      groups.set(appKey, { ...group, key: appKey, files, entries: Math.max(0, Math.round((group.entries * files.length) / group.files.length)), routes: new Set(group.routes) });
      for (const file of files) fileGroup.set(file, appKey);
    }
  }
}

function splitSparseGroups(groups: Map<string, Group>, fileGroup: Map<string, string>) {
  if (groups.size >= MIN_USEFUL_PARTS) return;
  for (const group of [...groups.values()].sort((a, b) => b.files.length - a.files.length)) {
    if (!SPLITTABLE.includes(group.type) || group.files.length < 4) continue;
    const dirs = group.files.map((f) => f.split("/").slice(0, -1));
    let common = dirs[0]!.length;
    for (const dir of dirs) {
      let i = 0;
      while (i < common && dir[i] === dirs[0]![i]) i += 1;
      common = i;
    }
    const buckets = new Map<string, string[]>();
    for (const file of group.files) {
      const parts = file.split("/");
      const rest = parts.slice(common);
      const segment = rest.length > 1 ? rest[0]! : MODULE_INDEX.test(rest[0]!) ? "" : rest[0]!.replace(/\.[^.]+$/, "");
      buckets.set(segment, [...(buckets.get(segment) ?? []), file]);
    }
    if (buckets.size < 3) continue;
    groups.delete(group.key);
    for (const [segment, files] of buckets) {
      const key = segment ? `${group.key}/${segment}` : group.key;
      const part: Group = {
        ...group,
        key,
        files,
        entries: segment ? 0 : group.entries,
        routes: new Set(),
        ...(segment ? { label: humanize(segment) || segment } : {}),
      };
      groups.set(key, part);
      for (const file of files) fileGroup.set(file, key);
    }
  }
}

const TYPE_ORDER: NodeType[] = ["page", "component", "state", "api", "auth", "service", "worker", "utility", "model", "database", "external"];

const OTHER_NAMES: Partial<Record<NodeType, string>> = {
  page: "Other pages",
  api: "Other endpoints",
  service: "Other services",
  component: "Other components",
  utility: "Other shared code",
};

const STREAMLIT_IMPORT = /^[ \t]*(?:import[ \t]+streamlit\b|from[ \t]+streamlit\b)/m;

/** "1_🌐_Community_Insights.py" -> "Community Insights". */
function scriptName(path: string): string {
  const base = path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "");
  return humanize(base.replace(/^\d+[_-]*/, "").replace(/[^\p{L}\p{N}_ -]+/gu, " ")) || "Script";
}

const scriptSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "script";

/**
 * A Streamlit file is a screen. A script that shares data with another runs on
 * its own, so it gets its own box instead of being folded into a group, where
 * its connections would be invisible.
 */
function standaloneClassification(path: string, text: string | undefined, sharesData: boolean): Classification | null {
  if (!path.endsWith(".py") || text === undefined) return null;
  const name = scriptName(path);
  if (STREAMLIT_IMPORT.test(text)) return { key: `page:${scriptSlug(name)}`, type: "page", layer: "frontend", resource: name, entry: true };
  if (sharesData) return { key: `script:${scriptSlug(name)}`, type: "service", layer: "backend", resource: name };
  return null;
}

function nodeName(group: Group): string {
  if (group.label) return group.label;
  const r = group.resource;
  if (group.key.startsWith("script:")) return `${r} script`;
  if (group.key.endsWith(":other")) return OTHER_NAMES[group.type] ?? "Other";
  switch (group.type) {
    case "page":
      if (group.key === "page:shell") return "App shell";
      return group.entries > 1 ? `${r} pages` : `${r} page`;
    case "api":
      return r === "App" ? "App API" : `${r} API`;
    case "component":
      return r ? `${r} components` : "Components";
    case "service":
      return !r ? "Core services" : group.key === "service:middleware" || group.key === "service:entry" ? r : `${r} service`;
    case "auth":
      return "Auth service";
    case "state":
      return r === "Hooks" ? "Hooks" : "State management";
    case "worker":
      return "Background jobs";
    case "utility":
      return r;
    case "model":
      return group.key === "data:schema" ? "Database schema" : r;
    default:
      return r || "Module";
  }
}

function describe(group: Group, frameworks: Set<string>): { description: string; concepts: string[] } {
  const route = [...group.routes].sort((a, b) => a.length - b.length)[0];
  const r = group.resource.toLowerCase();
  switch (group.type) {
    case "page":
      if (group.key === "page:shell") {
        return { description: "The root layout plus the loading, error and not-found screens every page shares.", concepts: ["Layouts", "Error handling"] };
      }
      return {
        description: `The ${r === "home" ? "home" : r} screen${group.entries > 1 ? "s" : ""} users see${route && route !== "/" ? ` at ${route}` : ""}, with the layouts and pieces that belong to ${group.entries > 1 ? "them" : "it"}.`,
        concepts: ["Routing", "UI rendering"],
      };
    case "component":
      return {
        description: `Reusable ${r && r !== "ui" ? `${r} ` : ""}interface pieces that pages are built from.`,
        concepts: ["Components", "Props"],
      };
    case "state":
      return { description: "Shared client-side state and logic used by components.", concepts: ["State management", "Hooks"] };
    case "api":
      return {
        description: `Server endpoints that handle requests for ${r === "app" ? "the app" : r}${route ? ` (${route})` : ""}: they validate input and call the logic behind them.`,
        concepts: frameworks.has("Next.js") ? ["Route handlers", "Server actions", "HTTP"] : ["REST API", "HTTP requests"],
      };
    case "auth":
      return {
        description: "Handles sign-in, sessions and checks who is allowed to do what.",
        concepts: ["Authentication", "Sessions", "Authorization"],
      };
    case "service":
      if (group.key === "service:middleware") {
        return { description: "Runs before requests reach pages or endpoints, e.g. to check sessions or redirect.", concepts: ["Middleware", "Request lifecycle"] };
      }
      if (group.key === "service:entry") {
        return { description: "Starts the application and wires its parts together.", concepts: ["Application entry point"] };
      }
      if (group.key.startsWith("script:")) {
        return { description: "A script you run on its own, which passes data to other parts through saved files.", concepts: ["Scripts", "Data pipelines"] };
      }
      return {
        description: `Business logic for ${r || "the app"}, kept separate from the endpoints that call it.`,
        concepts: ["Business logic", "Separation of concerns"],
      };
    case "worker":
      return { description: "Work that runs in the background instead of during a request.", concepts: ["Background jobs", "Queues"] };
    case "utility":
      return { description: `Shared ${r.replace(/^shared\s+/, "")} code used across the app.`, concepts: ["Code reuse", "Modules"] };
    case "model":
      if (group.key === "data:schema") {
        return { description: "Tables, columns and migrations that define how data is stored.", concepts: ["Database schema", "Migrations", "SQL"] };
      }
      if (group.key === "data:client") {
        return { description: "Sets up the connection the app uses to talk to its database.", concepts: ["Database clients", "Connection setup"] };
      }
      if (group.key === "data:access") {
        return { description: "Reads and writes data so the rest of the app doesn't query the database directly.", concepts: ["Repository pattern", "Data access"] };
      }
      return { description: "Defines the shape of the data the app works with.", concepts: ["Data modeling", "Types"] };
    default:
      return { description: "", concepts: [] };
  }
}

function relationshipFor(source: NodeType, target: ArchitectureNode): Relationship {
  if (target.type === "database") return "queries";
  if (target.type === "external") return "integrates";
  if ((target.type === "component" || target.type === "page") && (source === "page" || source === "component")) return "renders";
  if (target.type === "api") return "calls";
  if (target.type === "auth") return "authenticates";
  if (target.type === "model") return target.id === "data:access" || target.id === "data:client" ? "queries" : "uses";
  if (target.type === "utility") return "imports";
  return "uses";
}

/** Folds the smallest components of a crowded type into one "Other ..." node. */
function capGroups(groups: Map<string, Group>, fileGroup: Map<string, string>) {
  for (const [type, max] of Object.entries(MAX_PER_TYPE) as [NodeType, number][]) {
    const ofType = [...groups.values()].filter((g) => g.type === type).sort((a, b) => b.files.length - a.files.length);
    if (ofType.length <= max) continue;
    const overflow = ofType.slice(max - 1);
    const key = `${type}:other`;
    const merged: Group = {
      ...overflow[0]!,
      key,
      label: undefined,
      resource: "Other",
      files: [],
      entries: 0,
      routes: new Set(),
    };
    for (const group of overflow) {
      groups.delete(group.key);
      merged.files.push(...group.files);
      merged.entries += group.entries;
      for (const file of group.files) fileGroup.set(file, key);
    }
    merged.entries = Math.max(merged.entries, 2);
    groups.set(key, merged);
  }
}

function buildOneProject(input: BuildInput, root: string): Architecture {
  const frameworks = new Set(input.frameworks.map((f) => f.name));
  // Tests, docs and examples describe the app rather than make it up, so they
  // stay off the map unless they're nearly all there is.
  const allPaths = input.files.map((f) => f.path);
  const appPaths = allPaths.filter((path) => !supportRank(root ? path.slice(root.length + 1) : path));
  const paths = appPaths.filter((path) => isParseable(path)).length >= 5 ? appPaths : allPaths;
  const relative = (path: string) => (root ? path.slice(root.length + 1) : path);

  // Connections through saved files, found first because they decide which scripts get their own box.
  const flows = new Map<string, DataFlows>();
  for (const path of paths) {
    const text = input.contents.get(path);
    if (text !== undefined && path.endsWith(".py")) flows.set(path, extractDataFlows(path, text));
  }
  const dataLinks = linkDataFlows(flows);
  const dataScripts = new Set(dataLinks.flatMap((link) => [link.writer, link.reader]));

  // 1. Classify files into component groups.
  const groups = new Map<string, Group>();
  const fileGroup = new Map<string, string>();
  const fileRoute = new Map<string, string>();
  for (const path of paths) {
    const classification =
      standaloneClassification(path, input.contents.get(path), dataScripts.has(path)) ?? classifyFile(relative(path), { frameworks });
    if (!classification) continue;
    let group = groups.get(classification.key);
    if (!group) {
      group = { ...classification, files: [], entries: 0, routes: new Set() };
      groups.set(classification.key, group);
    }
    group.files.push(path);
    if (classification.entry) group.entries += 1;
    if (classification.route) {
      group.routes.add(classification.route);
      fileRoute.set(path, classification.route);
    }
    fileGroup.set(path, classification.key);
  }
  splitByApp(groups, fileGroup);
  splitSparseGroups(groups, fileGroup);
  capGroups(groups, fileGroup);

  const nodes = new Map<string, ArchitectureNode>();
  for (const group of groups.values()) {
    const { description, concepts } = describe(group, frameworks);
    nodes.set(group.key, {
      id: group.key,
      name: nodeName(group),
      type: group.type,
      layer: group.layer,
      description,
      files: group.files.slice().sort().slice(0, MAX_FILES_PER_NODE),
      fileCount: group.files.length,
      concepts,
    });
  }

  // 2. Connect groups through imports and API calls.
  const tsconfigs = new Map<string, string>();
  const goMods = new Map<string, string>();
  for (const [path, text] of input.contents) {
    if (/(^|\/)(tsconfig|jsconfig)(\.[\w-]+)?\.json$/.test(path)) tsconfigs.set(path, text);
    else if (/(^|\/)go\.mod$/.test(path)) goMods.set(path, text);
  }
  const resolve = createResolver({ paths, tsconfigs, goMods });

  const apiByRoute = new Map<string, string>();
  for (const group of groups.values()) {
    if (group.type !== "api") continue;
    for (const route of group.routes) {
      const first = route.split("/").filter(Boolean)[1];
      if (route.startsWith("/api/") && first) apiByRoute.set(first.toLowerCase(), group.key);
    }
  }
  // Servers whose routes aren't file paths (FastAPI, Express): an API file named
  // items.py or users.ts answers /api/…/items and /api/…/users.
  const apiByName = new Map<string, string | null>();
  for (const group of groups.values()) {
    if (group.type !== "api") continue;
    for (const file of group.files) {
      const name = file.slice(file.lastIndexOf("/") + 1).replace(/\.[^.]+$/, "").replace(/[-_.](routes?|router|controller|api|views?)$/i, "").toLowerCase();
      if (!name || /^(index|main|app|__init__|deps|utils?|router|routes)$/.test(name)) continue;
      apiByName.set(name, apiByName.has(name) && apiByName.get(name) !== group.key ? null : group.key);
    }
  }

  const edgeWeights = new Map<string, { source: string; target: string; weight: number; symbols: Map<string, number> }>();
  const addEdge = (source: string, target: string, symbols: string[] = []) => {
    if (source === target) return;
    const id = `${source}->${target}`;
    let edge = edgeWeights.get(id);
    if (edge) edge.weight += 1;
    else edgeWeights.set(id, (edge = { source, target, weight: 1, symbols: new Map() }));
    for (const symbol of symbols) edge.symbols.set(symbol, (edge.symbols.get(symbol) ?? 0) + 1);
  };
  const externals = new Map<string, ExternalService>();
  const packagesUsed = new Set<string>();
  const ormUsers = new Set<string>();
  let filesParsed = 0;
  let importsResolved = 0;

  for (const path of paths) {
    const source = fileGroup.get(path);
    const text = input.contents.get(path);
    if (!source || text === undefined) continue;
    filesParsed += 1;
    const { specifiers, apiCalls } = extractImports(path, text);
    const names = importedNames(path, text);
    for (const specifier of specifiers) {
      const resolution = resolve(path, specifier);
      if (resolution.kind === "internal") {
        importsResolved += 1;
        for (const target of resolution.paths) {
          const targetGroup = fileGroup.get(target);
          if (targetGroup) addEdge(source, targetGroup, names.get(specifier));
        }
      } else if (resolution.kind === "external") {
        packagesUsed.add(resolution.name);
        if (/^(@prisma\/client|drizzle-orm|prisma|typeorm|sequelize|knex|kysely|sqlmodel|sqlalchemy|peewee|tortoise|databases)$/.test(resolution.name)) ormUsers.add(source);
        const service = externalForPackage(resolution.name);
        if (service) {
          externals.set(service.id, service);
          addEdge(source, service.id);
        }
      }
    }
    for (const call of apiCalls) {
      // "/api/v1/items/{id}" is about "items": skip "api" and version segments.
      const segments = call.split("/").filter(Boolean).slice(1).filter((s) => !/^v\d+$/i.test(s)).map((s) => s.toLowerCase());
      const first = segments[0];
      const target = first ? (apiByRoute.get(first) ?? apiByName.get(first) ?? undefined) : undefined;
      if (target && target !== source) addEdge(source, target, [call]);
    }
  }

  // Database drivers are often only listed as dependencies (psycopg for SQLModel).
  for (const [path, text] of input.contents) {
    if (!/(^|\/)(pyproject\.toml|requirements[\w.-]*\.txt|Pipfile)$/.test(path)) continue;
    for (const match of text.matchAll(/^\s*"?([A-Za-z][\w.-]*)(?:\[[^\]]*\])?\s*(?:[<>=!~;,"]|$)/gm)) packagesUsed.add(match[1]!.toLowerCase());
  }

  // ORMs talk to a database we can usually name from the schema.
  if (ormUsers.size) {
    const prismaSchema = [...input.contents].find(([p]) => p.endsWith(".prisma"))?.[1];
    const prismaProvider = prismaSchema?.match(/datasource\s+\w+\s*\{[^}]*provider\s*=\s*"(\w+)"/)?.[1] ?? null;
    const database = databaseForOrm({ prismaProvider, packages: packagesUsed });
    if (database) {
      externals.set(database.id, database);
      for (const source of ormUsers) addEdge(source, database.id);
    }
  }

  for (const service of externals.values()) {
    nodes.set(service.id, {
      id: service.id,
      name: service.name,
      type: service.type,
      layer: service.layer,
      description: service.description,
      files: [],
      fileCount: 0,
      concepts: service.concepts,
    });
  }

  // The schema defines the database it is applied to.
  if (nodes.has("data:schema")) {
    const database = [...externals.values()].find((s) => s.type === "database" && s.id !== "ext-redis");
    if (database) edgeWeights.set(`data:schema->${database.id}`, { source: "data:schema", target: database.id, weight: 1, symbols: new Map() });
  }

  const dataEdges = new Map<string, { source: string; target: string; files: Set<string> }>();
  for (const link of dataLinks) {
    const source = fileGroup.get(link.writer);
    const target = fileGroup.get(link.reader);
    if (!source || !target || source === target) continue;
    const id = `${source}=>${target}`;
    const edge = dataEdges.get(id) ?? { source, target, files: new Set<string>() };
    edge.files.add(link.file);
    dataEdges.set(id, edge);
  }

  const edges: ArchitectureEdge[] = [...edgeWeights.entries()]
    .filter(([, e]) => nodes.has(e.source) && nodes.has(e.target))
    .map(([id, e]) => {
      const target = nodes.get(e.target)!;
      const relationship =
        e.source === "data:schema" ? "defines" : externals.has(e.target) ? externals.get(e.target)!.relationship : relationshipFor(nodes.get(e.source)!.type, target);
      const symbols = [...e.symbols].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name).slice(0, MAX_SYMBOLS);
      return { id, source: e.source, target: e.target, relationship, weight: e.weight, ...(symbols.length ? { symbols } : {}) };
    })
    .concat(
      [...dataEdges.entries()].map(([id, e]) => ({
        id,
        source: e.source,
        target: e.target,
        relationship: "shares-data" as const,
        weight: e.files.size,
        dataFiles: [...e.files].sort(),
      })),
    )
    .sort((a, b) => a.id.localeCompare(b.id));

  // 3. What the code itself says about each part: its opening comment, the
  // endpoints it serves, and the functions other parts take from it.
  const usedNames = new Map<string, Map<string, number>>();
  for (const e of edgeWeights.values()) {
    const counts = usedNames.get(e.target) ?? new Map<string, number>();
    for (const [name, count] of e.symbols) if (!name.startsWith("/")) counts.set(name, (counts.get(name) ?? 0) + count);
    usedNames.set(e.target, counts);
  }
  for (const group of groups.values()) {
    const node = nodes.get(group.key);
    if (!node) continue;
    const readable = group.files
      .filter((path) => input.contents.has(path))
      .sort((a, b) => Number(!MAIN_FILE.test(b)) - Number(!MAIN_FILE.test(a)) || a.split("/").length - b.split("/").length || a.length - b.length);
    // A comment above one helper describes that helper, so it only speaks for a one-file part.
    let doc: string | null = null;
    // In a bigger part, only a main file's comment speaks for the whole part.
    const describers = group.files.length <= 2 ? readable : readable.filter((path) => MAIN_FILE.test(path));
    for (const path of describers.slice(0, 12)) {
      doc = leadingComment(path, input.contents.get(path)!, { nearExport: group.files.length === 1 });
      if (doc) break;
    }
    const served = readable.flatMap((path) => endpoints(path, input.contents.get(path)!, fileRoute.get(path)));
    const used = [...(usedNames.get(group.key) ?? [])].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
    const exported = readable.slice(0, 30).flatMap((path) => exportedNames(path, input.contents.get(path)!));
    const highlights = [...new Set([...served, ...used, ...exported])].slice(0, MAX_HIGHLIGHTS);
    if (highlights.length) node.highlights = highlights;
    if (doc) node.description = (node.description ? `${doc} ${node.description}` : doc).slice(0, 600);
  }

  const sortedNodes = [...nodes.values()].sort(
    (a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || b.fileCount - a.fileCount || a.name.localeCompare(b.name),
  );
  const usedLayers = new Set(sortedNodes.map((n) => n.layer));

  return {
    version: 1,
    revision: MAP_REVISION,
    generatedAt: (input.now ?? new Date()).toISOString(),
    commitSha: input.commitSha,
    snapshotId: input.snapshotId,
    source: "static",
    nodes: sortedNodes,
    edges,
    layers: LAYERS.filter((layer) => usedLayers.has(layer.id)).map(({ id, name }) => ({ id, name })),
    stats: { filesMapped: fileGroup.size, filesParsed, importsResolved },
  };
}

/** Repositories that are mostly writing get a map of their README, data and automation. */
function withDocs(map: Architecture, input: BuildInput): Architecture {
  if (map.nodes.filter((n) => n.fileCount > 0).length >= 2) return map;
  const docs = buildDocsMap({ paths: [...new Set([...input.files.map((f) => f.path), ...input.contents.keys()])], contents: input.contents });
  if (!docs.nodes.length) return map;
  // A script the docs map already shows on its own replaces the code part that held only it.
  const scripted = new Set(docs.nodes.filter((n) => n.id.startsWith("docs:script")).flatMap((n) => n.files));
  const replaced = new Set(map.nodes.filter((n) => n.fileCount > 0 && n.files.every((f) => scripted.has(f))).map((n) => n.id));
  const kept = map.nodes.filter((n) => !replaced.has(n.id));
  const ids = new Set(kept.map((n) => n.id));
  const nodes = [...docs.nodes.filter((n) => !ids.has(n.id)), ...kept];
  const usedLayers = new Set(nodes.map((n) => n.layer));
  return {
    ...map,
    nodes,
    edges: [...docs.edges, ...map.edges.filter((e) => !replaced.has(e.source) && !replaced.has(e.target))],
    layers: LAYERS.filter((layer) => usedLayers.has(layer.id)).map(({ id, name }) => ({ id, name })),
    stats: { ...map.stats, filesMapped: map.stats.filesMapped + docs.nodes.reduce((sum, n) => sum + (n.id.startsWith("docs:section") ? 0 : n.fileCount), 0) },
  };
}

/** Projects that import each other's files are really one project. */
function mergeConnectedProjects(input: BuildInput, projects: RepoProject[]): RepoProject[] {
  const paths = input.files.map((f) => f.path);
  const tsconfigs = new Map<string, string>();
  const goMods = new Map<string, string>();
  for (const [path, text] of input.contents) {
    if (/(^|\/)(tsconfig|jsconfig)(\.[\w-]+)?\.json$/.test(path)) tsconfigs.set(path, text);
    else if (/(^|\/)go\.mod$/.test(path)) goMods.set(path, text);
  }
  const resolve = createResolver({ paths, tsconfigs, goMods });

  const parent = new Map(projects.map((project) => [project.root, project.root]));
  const find = (root: string): string => (parent.get(root) === root ? root : find(parent.get(root)!));
  for (const [path, text] of input.contents) {
    const from = projectOf(path, projects);
    if (!from) continue;
    for (const specifier of extractImports(path, text).specifiers) {
      const resolution = resolve(path, specifier);
      if (resolution.kind !== "internal") continue;
      for (const target of resolution.paths) {
        const to = projectOf(target, projects);
        if (to && to.root !== from.root) parent.set(find(to.root), find(from.root));
      }
    }
  }

  const merged = new Map<string, string[]>();
  for (const project of projects) merged.set(find(project.root), [...(merged.get(find(project.root)) ?? []), project.root]);
  return [...merged.values()].map((roots) => {
    if (roots.length === 1) return projects.find((project) => project.root === roots[0])!;
    const root = commonRoot(roots);
    return { root, name: root.slice(root.lastIndexOf("/") + 1) };
  });
}

/** Builds the map, keeping separate projects in one repository apart. */
export function buildArchitecture(input: BuildInput): Architecture {
  const repoFiles = repoFileList(input.allPaths ?? input.files.map((f) => f.path));
  return { ...buildMap(input), repoFiles, fileLinks: fileLinks(input, repoFiles), hiddenFiles: input.hiddenFiles ?? 0 };
}

/** Every import from one repository file to another, as positions in the file list. */
export function fileLinks(input: BuildInput, repoFiles: string[]): [number, number][] {
  const tsconfigs = new Map<string, string>();
  const goMods = new Map<string, string>();
  const packageJsons = new Map<string, string>();
  for (const [path, text] of input.contents) {
    if (/(^|\/)(tsconfig|jsconfig)(\.[\w-]+)?\.json$/.test(path)) tsconfigs.set(path, text);
    else if (/(^|\/)go\.mod$/.test(path)) goMods.set(path, text);
    else if (/(^|\/)package\.json$/.test(path) && !path.includes("node_modules/")) packageJsons.set(path, text);
  }
  // Resolve against every file in the repository, not only the ones the map is built from.
  const paths = [...new Set([...repoFiles, ...input.files.map((f) => f.path)])];
  const resolve = createResolver({ paths, tsconfigs, goMods, packageJsons });
  const position = new Map(repoFiles.map((path, i) => [path, i]));
  const seen = new Set<string>();
  const links: [number, number][] = [];
  for (const [path, text] of input.contents) {
    const from = position.get(path);
    if (from === undefined || !isParseable(path)) continue;
    for (const specifier of [...extractImports(path, text).specifiers, ...pythonSubmodules(path, text)]) {
      const resolution = resolve(path, specifier);
      if (resolution.kind !== "internal") continue;
      for (const target of resolution.paths) {
        const to = position.get(target);
        if (to === undefined || to === from || seen.has(`${from}>${to}`)) continue;
        seen.add(`${from}>${to}`);
        links.push([from, to]);
        if (links.length >= MAX_FILE_LINKS) return links;
      }
    }
  }
  return links.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/**
 * "from app.api.routes import items, users" imports the files items.py and
 * users.py, not only the package; these are the extra module names to try.
 * Names that aren't modules (a class or function) simply don't resolve to a
 * deeper file and fall back to the package itself.
 */
function pythonSubmodules(path: string, text: string): string[] {
  if (!path.endsWith(".py")) return [];
  const out: string[] = [];
  for (const match of text.matchAll(/^[ \t]*from[ \t]+(\.*[\w.]*[\w])[ \t]+import[ \t]+(\([^)]*\)|[\w, \t]+)/gm)) {
    for (const name of match[2]!.replace(/[()]/g, "").split(",")) {
      const trimmed = name.trim().split(/\s+as\s+/)[0];
      if (trimmed && /^\w+$/.test(trimmed)) out.push(`${match[1]}.${trimmed}`);
    }
  }
  return out;
}

function buildMap(input: BuildInput): Architecture {
  const detected = detectProjects(input.files.map((f) => f.path));
  const projects = detected.length > 1 ? mergeConnectedProjects(input, detected) : detected;
  if (projects.length <= 1) return withDocs(buildOneProject(input, projects[0]?.root ?? ""), input);

  const now = input.now ?? new Date();
  const seen = new Map<string, number>();
  const parts = projects.map((project) => {
    const inside = (path: string) => projectOf(path, [project]) !== undefined;
    const base = scriptSlug(project.name || "project").slice(0, 40);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    const map = buildOneProject(
      {
        ...input,
        now,
        files: input.files.filter((file) => inside(file.path)),
        contents: new Map([...input.contents].filter(([path]) => inside(path))),
      },
      project.root,
    );
    return { project, prefix: count > 1 ? `${base}-${count}` : base, map };
  });

  const usedLayers = new Set(parts.flatMap(({ map }) => map.nodes.map((node) => node.layer)));
  return {
    version: 1,
    revision: MAP_REVISION,
    generatedAt: now.toISOString(),
    commitSha: input.commitSha,
    snapshotId: input.snapshotId,
    source: "static",
    nodes: parts.flatMap(({ project, prefix, map }) => map.nodes.map((node) => ({ ...node, id: `${prefix}/${node.id}`, project: project.name }))),
    edges: parts.flatMap(({ prefix, map }) =>
      map.edges.map((edge) => ({ ...edge, id: `${prefix}/${edge.id}`, source: `${prefix}/${edge.source}`, target: `${prefix}/${edge.target}` })),
    ),
    layers: LAYERS.filter((layer) => usedLayers.has(layer.id)).map(({ id, name }) => ({ id, name })),
    stats: {
      filesMapped: parts.reduce((sum, { map }) => sum + map.stats.filesMapped, 0),
      filesParsed: parts.reduce((sum, { map }) => sum + map.stats.filesParsed, 0),
      importsResolved: parts.reduce((sum, { map }) => sum + map.stats.importsResolved, 0),
    },
  };
}

/** A short plain-language summary used until (or instead of) an AI summary. */
export function staticSummary(architecture: Architecture, stack: string | null): string {
  const projectNames = [...new Set(architecture.nodes.flatMap((node) => (node.project ? [node.project] : [])))];
  if (projectNames.length > 1) return `This repository holds ${projectNames.length} separate projects: ${projectNames.join(", ")}.`;
  const count = (type: NodeType) => architecture.nodes.filter((n) => n.type === type).length;
  const parts: string[] = [];
  const pages = count("page");
  const apis = count("api");
  const services = count("service") + count("auth");
  if (pages) parts.push(`${pages} page group${pages === 1 ? "" : "s"}`);
  if (apis) parts.push(`${apis} API area${apis === 1 ? "" : "s"}`);
  if (services) parts.push(`${services} backend service${services === 1 ? "" : "s"}`);
  const external = architecture.nodes.filter((n) => n.layer === "external" || n.type === "database").map((n) => n.name);
  const lead = stack ? `A ${stack} application` : "An application";
  const body = parts.length ? ` with ${parts.join(", ")}` : "";
  const tail = external.length ? `. It relies on ${external.join(", ")}.` : ".";
  return `${lead}${body}${tail}`;
}
