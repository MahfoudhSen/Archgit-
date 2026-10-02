import {
  type Architecture,
  type ArchitectureEdge,
  type ArchitectureNode,
  LAYERS,
  type NodeType,
  type Relationship,
} from "@/lib/architecture/types";
import type { DetectedFramework } from "@/server/ingestion/detect";
import { type Classification, classifyFile } from "./classify";
import { databaseForOrm, type ExternalService, externalForPackage } from "./externals";
import { extractImports } from "./imports";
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
};

const MAX_PER_TYPE: Partial<Record<NodeType, number>> = { page: 8, api: 8, service: 8, component: 6, utility: 4 };
const MAX_FILES_PER_NODE = 400;

type Group = Classification & { files: string[]; entries: number; routes: Set<string> };

const TYPE_ORDER: NodeType[] = ["page", "component", "state", "api", "auth", "service", "worker", "utility", "model", "database", "external"];

const OTHER_NAMES: Partial<Record<NodeType, string>> = {
  page: "Other pages",
  api: "Other endpoints",
  service: "Other services",
  component: "Other components",
  utility: "Other shared code",
};

function nodeName(group: Group): string {
  const r = group.resource;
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
      return {
        description: `Business logic for ${r || "the app"}, kept separate from the endpoints that call it.`,
        concepts: ["Business logic", "Separation of concerns"],
      };
    case "worker":
      return { description: "Work that runs in the background instead of during a request.", concepts: ["Background jobs", "Queues"] };
    case "utility":
      return { description: `Shared ${r} code used across the app.`, concepts: ["Code reuse", "Modules"] };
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

export function buildArchitecture(input: BuildInput): Architecture {
  const frameworks = new Set(input.frameworks.map((f) => f.name));
  const paths = input.files.map((f) => f.path);

  // 1. Classify files into component groups.
  const groups = new Map<string, Group>();
  const fileGroup = new Map<string, string>();
  for (const path of paths) {
    const classification = classifyFile(path, { frameworks });
    if (!classification) continue;
    let group = groups.get(classification.key);
    if (!group) {
      group = { ...classification, files: [], entries: 0, routes: new Set() };
      groups.set(classification.key, group);
    }
    group.files.push(path);
    if (classification.entry) group.entries += 1;
    if (classification.route) group.routes.add(classification.route);
    fileGroup.set(path, classification.key);
  }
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

  const edgeWeights = new Map<string, { source: string; target: string; weight: number }>();
  const addEdge = (source: string, target: string) => {
    if (source === target) return;
    const id = `${source}->${target}`;
    const edge = edgeWeights.get(id);
    if (edge) edge.weight += 1;
    else edgeWeights.set(id, { source, target, weight: 1 });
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
    for (const specifier of specifiers) {
      const resolution = resolve(path, specifier);
      if (resolution.kind === "internal") {
        importsResolved += 1;
        for (const target of resolution.paths) {
          const targetGroup = fileGroup.get(target);
          if (targetGroup) addEdge(source, targetGroup);
        }
      } else if (resolution.kind === "external") {
        packagesUsed.add(resolution.name);
        if (/^(@prisma\/client|drizzle-orm|prisma|typeorm|sequelize|knex|kysely)$/.test(resolution.name)) ormUsers.add(source);
        const service = externalForPackage(resolution.name);
        if (service) {
          externals.set(service.id, service);
          addEdge(source, service.id);
        }
      }
    }
    for (const call of apiCalls) {
      const first = call.split("/").filter(Boolean)[1]?.toLowerCase();
      const target = first ? apiByRoute.get(first) : undefined;
      if (target) addEdge(source, target);
    }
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
    if (database) edgeWeights.set(`data:schema->${database.id}`, { source: "data:schema", target: database.id, weight: 1 });
  }

  const edges: ArchitectureEdge[] = [...edgeWeights.entries()]
    .filter(([, e]) => nodes.has(e.source) && nodes.has(e.target))
    .map(([id, e]) => {
      const target = nodes.get(e.target)!;
      const relationship =
        e.source === "data:schema" ? "defines" : externals.has(e.target) ? externals.get(e.target)!.relationship : relationshipFor(nodes.get(e.source)!.type, target);
      return { id, source: e.source, target: e.target, relationship, weight: e.weight };
    })
    .sort((a, b) => a.id.localeCompare(b.id));

  const sortedNodes = [...nodes.values()].sort(
    (a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || b.fileCount - a.fileCount || a.name.localeCompare(b.name),
  );
  const usedLayers = new Set(sortedNodes.map((n) => n.layer));

  return {
    version: 1,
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

/** A short plain-language summary used until (or instead of) an AI summary. */
export function staticSummary(architecture: Architecture, stack: string | null): string {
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
