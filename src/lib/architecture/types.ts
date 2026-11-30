import { z } from "zod";

/**
 * The architecture model stored in projects.architecture_state (spec 5, 20).
 * Shared by the server (which produces it) and the map (which renders it),
 * so it lives outside src/server and has no secrets in it.
 */

export const LAYERS = [
  { id: "frontend", name: "Frontend" },
  { id: "api", name: "API" },
  { id: "backend", name: "Backend" },
  { id: "data", name: "Data" },
  { id: "external", name: "External services" },
] as const;

export type LayerId = (typeof LAYERS)[number]["id"];

export const NODE_TYPES = [
  "page",
  "component",
  "state",
  "api",
  "service",
  "auth",
  "worker",
  "utility",
  "model",
  "database",
  "external",
] as const;

export type NodeType = (typeof NODE_TYPES)[number];

export const RELATIONSHIPS = [
  "renders",
  "calls",
  "uses",
  "queries",
  "authenticates",
  "integrates",
  "defines",
  "imports",
  "shares-data",
] as const;

export type Relationship = (typeof RELATIONSHIPS)[number];

const nodeSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(80),
  type: z.enum(NODE_TYPES),
  layer: z.enum(LAYERS.map((layer) => layer.id) as [LayerId, ...LayerId[]]),
  description: z.string().max(600).default(""),
  files: z.array(z.string()).default([]),
  fileCount: z.number().int().nonnegative().default(0),
  concepts: z.array(z.string()).default([]),
  /** Set when a repository holds several separate projects. */
  project: z.string().optional(),
  /** The subsystem this part belongs to, on detailed (AI) maps. */
  group: z.string().max(60).optional(),
  /** What the code shows this part offers: endpoints it serves, or the functions other parts use. */
  highlights: z.array(z.string().max(80)).max(12).optional(),
  /** A short line shown on the box in place of the file count, e.g. "42 entries". */
  detail: z.string().max(40).optional(),
  /** Holds the repository's supporting files (tests, docs, config…) rather than app code. */
  support: z.boolean().optional(),
});

const edgeSchema = z.object({
  id: z.string(),
  source: z.string(),
  target: z.string(),
  relationship: z.enum(RELATIONSHIPS),
  /** How many file-level references back this edge. */
  weight: z.number().int().positive().default(1),
  /** The files behind a "shares-data" connection. */
  dataFiles: z.array(z.string()).optional(),
  /** The names one side takes from the other in the code, e.g. ["signIn", "getUser"]. */
  symbols: z.array(z.string().max(80)).max(8).optional(),
  /** A short verb for this specific connection, on detailed (AI) maps. */
  label: z.string().max(40).optional(),
  /** The file where this connection can be seen in the code. */
  evidence: z.string().optional(),
  /** True when the connection was implied but not seen in the code that was read. */
  inferred: z.boolean().optional(),
});

/** Bumped when maps gain detail, so saved guest maps are made again. */
export const MAP_REVISION = 10;

export const architectureSchema = z.object({
  version: z.literal(1),
  revision: z.number().int().optional(),
  /** For AI maps: which model made it, how many tokens it used and the approximate cost. */
  generation: z
    .object({
      model: z.string().max(80),
      inputTokens: z.number().int().nonnegative(),
      outputTokens: z.number().int().nonnegative(),
      costUsd: z.number().nonnegative().nullable(),
      paidBy: z.enum(["visitor", "site"]),
    })
    .optional(),
  generatedAt: z.string(),
  commitSha: z.string().nullable(),
  snapshotId: z.string().nullable(),
  /**
   * "static": code analysis only. "static+ai": AI wrote the descriptions.
   * "ai": a detailed map AI planned from the file tree, README and code, with
   * every path and connection checked against the repository.
   */
  source: z.enum(["static", "static+ai", "ai"]),
  nodes: z.array(nodeSchema),
  edges: z.array(edgeSchema),
  layers: z.array(z.object({ id: z.string(), name: z.string() })),
  stats: z
    .object({ filesMapped: z.number().int(), filesParsed: z.number().int(), importsResolved: z.number().int() })
    .default({ filesMapped: 0, filesParsed: 0, importsResolved: 0 }),
  /** Every file in the repository, for the file tree beside the map. Maps made before it existed don't have it. */
  repoFiles: z.array(z.string()).optional(),
  /**
   * Which file uses which, as positions in repoFiles: [from, to]. Draws the
   * arrows between folders. Maps made before it existed don't have it.
   */
  /** Secret files (.env and the like) left out of repoFiles on purpose. */
  hiddenFiles: z.number().int().nonnegative().optional(),
  fileLinks: z.array(z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()])).optional(),
});

/** Most files kept for the file tree, so a huge repository's map stays a reasonable size. */
export const MAX_REPO_FILES = 10_000;

/** The repository's file list, sorted and capped, to store with a map. */
export function repoFileList(paths: string[]): string[] {
  return [...new Set(paths)].sort().slice(0, MAX_REPO_FILES);
}

/** Most file-to-file links kept with a map. */
export const MAX_FILE_LINKS = 40_000;

export type ArchitectureNode = z.infer<typeof nodeSchema>;
export type ArchitectureEdge = z.infer<typeof edgeSchema>;
export type Architecture = z.infer<typeof architectureSchema>;

/**
 * Reads architecture_state. Projects created before analysis existed hold
 * the empty default ({nodes: [], edges: [], layers: []}); those, and anything
 * that doesn't validate, read as "not analyzed yet".
 */
export function parseArchitecture(value: unknown): Architecture | null {
  const parsed = architectureSchema.safeParse(value);
  if (!parsed.success || parsed.data.nodes.length === 0) return null;
  return parsed.data;
}

export const NODE_TYPE_LABELS: Record<NodeType, string> = {
  page: "Page",
  component: "Components",
  state: "State",
  api: "API",
  service: "Service",
  auth: "Auth",
  worker: "Background jobs",
  utility: "Utilities",
  model: "Data model",
  database: "Database",
  external: "External service",
};

export const RELATIONSHIP_LABELS: Record<Relationship, string> = {
  renders: "renders",
  calls: "calls",
  uses: "uses",
  queries: "queries",
  authenticates: "authenticates with",
  integrates: "integrates with",
  defines: "defines",
  imports: "depends on",
  "shares-data": "passes data to",
};

/** How a connection reads on the map: "calls signIn +2", or its own label. */
export function edgeText(edge: Pick<ArchitectureEdge, "relationship" | "label" | "symbols">): string {
  if (edge.label) return edge.label;
  const verb = RELATIONSHIP_LABELS[edge.relationship];
  const [first, ...rest] = edge.symbols ?? [];
  if (!first) return verb;
  return `${verb} ${first}${rest.length ? ` +${rest.length}` : ""}`;
}
