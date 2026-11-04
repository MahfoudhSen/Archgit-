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
});

export const architectureSchema = z.object({
  version: z.literal(1),
  generatedAt: z.string(),
  commitSha: z.string().nullable(),
  snapshotId: z.string().nullable(),
  /** "static" when built from code analysis only, "static+ai" when AI wrote the descriptions. */
  source: z.enum(["static", "static+ai"]),
  nodes: z.array(nodeSchema),
  edges: z.array(edgeSchema),
  layers: z.array(z.object({ id: z.string(), name: z.string() })),
  stats: z
    .object({ filesMapped: z.number().int(), filesParsed: z.number().int(), importsResolved: z.number().int() })
    .default({ filesMapped: 0, filesParsed: 0, importsResolved: 0 }),
});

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
