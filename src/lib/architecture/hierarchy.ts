import type { Architecture, ArchitectureNode, LayerId, NodeType } from "./types";

/**
 * The network view of the architecture: one "Code" root that splits into
 * Frontend and Backend, then into groups (pages, services, data, ...), then
 * into the parts the analysis found, then into their files. Learners open it
 * one level at a time instead of seeing every part at once.
 */

export type Side = "frontend" | "backend";
export type TreeKind = "root" | "side" | "group" | "part" | "file" | "more";

export type TreeNode = {
  id: string;
  kind: TreeKind;
  name: string;
  side: Side | null;
  /** Colors the node: the side for root and sides, the layer for groups and below. */
  tone: LayerId | "root";
  /** Files under this node, counted from the analysis rather than the files listed. */
  fileCount: number;
  /** One-line explanation for learners (root, sides and groups). */
  blurb: string;
  part?: ArchitectureNode;
  path?: string;
  children: TreeNode[];
};

export const ROOT_ID = "code";

const SIDES: Record<Side, { name: string; blurb: string }> = {
  frontend: {
    name: "Frontend",
    blurb: "Everything that runs in the browser: the screens people see and the pieces they are built from.",
  },
  backend: {
    name: "Backend",
    blurb: "Everything that runs on the server: endpoints, business logic, data and the services the app talks to.",
  },
};

type GroupKey = NodeType | "data";

const GROUPS: Record<GroupKey, { name: string; blurb: string }> = {
  page: { name: "Pages", blurb: "Screens a user can open. Each one is a route with its own URL." },
  component: { name: "Components", blurb: "Reusable building blocks that pages are assembled from." },
  state: { name: "State", blurb: "Data the browser keeps track of while someone uses the app." },
  api: {
    name: "API",
    blurb: "The doors into the server: route handlers and server actions the frontend calls.",
  },
  service: {
    name: "Services",
    blurb: "Business logic, kept apart from the endpoints so it can be reused and tested.",
  },
  auth: { name: "Auth", blurb: "Code that decides who someone is and what they are allowed to do." },
  worker: { name: "Background jobs", blurb: "Work that runs outside a request, on a schedule or a queue." },
  utility: { name: "Utilities", blurb: "Small shared helpers used across the codebase." },
  model: { name: "Data models", blurb: "The shape of the data the app stores." },
  database: { name: "Database", blurb: "Where data lives between requests." },
  data: { name: "Data", blurb: "How the app describes, stores and reads its data." },
  external: { name: "External services", blurb: "Other companies' APIs the app depends on." },
};

/** Order groups appear in, top to bottom: from what users see down to what the code depends on. */
const GROUP_ORDER: GroupKey[] = [
  "page",
  "component",
  "state",
  "api",
  "auth",
  "service",
  "worker",
  "utility",
  "data",
  "model",
  "database",
  "external",
];

export const FILES_PER_PART = 8;

export function sideOf(layer: LayerId): Side {
  return layer === "frontend" ? "frontend" : "backend";
}

/** API, data and external layers each read as one group; inside the other layers, parts group by type. */
function groupKeyOf(node: ArchitectureNode): GroupKey {
  if (node.layer === "api" || node.layer === "external") return node.layer;
  if (node.layer === "data") return "data";
  return node.type;
}

export function groupIdOf(node: ArchitectureNode): string {
  return `group:${sideOf(node.layer)}:${groupKeyOf(node)}`;
}

export function buildCodeTree(architecture: Pick<Architecture, "nodes">): TreeNode {
  const sides: TreeNode[] = [];
  for (const side of ["frontend", "backend"] as const) {
    const parts = architecture.nodes.filter((n) => sideOf(n.layer) === side);
    const groups = new Map<GroupKey, ArchitectureNode[]>();
    for (const part of parts) {
      const key = groupKeyOf(part);
      groups.set(key, [...(groups.get(key) ?? []), part]);
    }

    const groupNodes = [...groups.entries()]
      .sort(([a], [b]) => GROUP_ORDER.indexOf(a) - GROUP_ORDER.indexOf(b))
      .map(([key, members]): TreeNode => {
        const children = [...members].sort((a, b) => a.name.localeCompare(b.name)).map(partNode);
        return {
          id: `group:${side}:${key}`,
          kind: "group",
          name: GROUPS[key].name,
          side,
          tone: members[0]!.layer,
          fileCount: sum(children),
          blurb: GROUPS[key].blurb,
          children,
        };
      });

    sides.push({
      id: `side:${side}`,
      kind: "side",
      name: SIDES[side].name,
      side,
      tone: side,
      fileCount: sum(groupNodes),
      blurb: SIDES[side].blurb,
      children: groupNodes,
    });
  }

  return {
    id: ROOT_ID,
    kind: "root",
    name: "Code",
    side: null,
    tone: "root",
    fileCount: sum(sides),
    blurb: "Your whole codebase. It splits into the frontend people see and the backend that serves it.",
    children: sides,
  };
}

function partNode(part: ArchitectureNode): TreeNode {
  const files: TreeNode[] = part.files.slice(0, FILES_PER_PART).map((path) => ({
    id: `file:${part.id}:${path}`,
    kind: "file",
    name: path.split("/").pop() ?? path,
    side: sideOf(part.layer),
    tone: part.layer,
    fileCount: 1,
    blurb: "",
    path,
    children: [],
  }));
  const hidden = part.fileCount - files.length;
  if (hidden > 0) {
    files.push({
      id: `more:${part.id}`,
      kind: "more",
      name: `${hidden} more file${hidden === 1 ? "" : "s"}`,
      side: sideOf(part.layer),
      tone: part.layer,
      fileCount: hidden,
      blurb: "",
      children: [],
    });
  }
  return {
    id: part.id,
    kind: "part",
    name: part.name,
    side: sideOf(part.layer),
    tone: part.layer,
    fileCount: part.fileCount,
    blurb: part.description,
    part,
    children: files,
  };
}

function sum(nodes: TreeNode[]): number {
  return nodes.reduce((total, n) => total + n.fileCount, 0);
}

/** Ids from the root down to the node, root first; empty when the id is not in the tree. */
export function pathTo(root: TreeNode, id: string): string[] {
  if (root.id === id) return [root.id];
  for (const child of root.children) {
    const path = pathTo(child, id);
    if (path.length) return [root.id, ...path];
  }
  return [];
}

export function findNode(root: TreeNode, id: string): TreeNode | null {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return null;
}

export const TREE_SIZES: Record<TreeKind, { width: number; height: number }> = {
  root: { width: 196, height: 64 },
  side: { width: 196, height: 64 },
  group: { width: 196, height: 56 },
  part: { width: 216, height: 56 },
  file: { width: 216, height: 32 },
  more: { width: 216, height: 32 },
};

const COLUMN_GAP = 88;
const SIBLING_GAP = 14;
/** Extra space between children of different parents, so branches read as separate. */
const BRANCH_GAP = 18;

export type PlacedNode = { node: TreeNode; depth: number; x: number; y: number; width: number; height: number };
export type TreeLayout = { nodes: PlacedNode[]; links: { source: string; target: string }[] };

/**
 * Left-to-right tree: depth sets the column, leaves stack top to bottom and
 * every parent sits centered on its visible children. Only children of
 * expanded nodes are placed.
 */
export function layoutTree(root: TreeNode, expanded: ReadonlySet<string>): TreeLayout {
  const columnX: number[] = [];
  const placed: PlacedNode[] = [];
  const links: TreeLayout["links"] = [];
  let cursor = 0;

  // First pass: column widths from the widest visible node at each depth.
  const widths: number[] = [];
  const measure = (node: TreeNode, depth: number) => {
    widths[depth] = Math.max(widths[depth] ?? 0, TREE_SIZES[node.kind].width);
    if (expanded.has(node.id)) for (const child of node.children) measure(child, depth + 1);
  };
  measure(root, 0);
  for (let depth = 0; depth < widths.length; depth++) {
    columnX.push(depth === 0 ? 0 : columnX[depth - 1]! + widths[depth - 1]! + COLUMN_GAP);
  }

  // Returns the vertical center of the placed node.
  const place = (node: TreeNode, depth: number): number => {
    const { width, height } = TREE_SIZES[node.kind];
    const children = expanded.has(node.id) ? node.children : [];
    let center: number;
    if (children.length === 0) {
      center = cursor + height / 2;
      cursor += height + SIBLING_GAP;
    } else {
      const centers = children.map((child) => {
        links.push({ source: node.id, target: child.id });
        return place(child, depth + 1);
      });
      cursor += BRANCH_GAP;
      center = (centers[0]! + centers[centers.length - 1]!) / 2;
    }
    placed.push({ node, depth, x: columnX[depth]!, y: center - height / 2, width, height });
    return center;
  };
  place(root, 0);

  // A parent can be taller than its children's span; push overlapping siblings apart per column.
  const byColumn = new Map<number, PlacedNode[]>();
  for (const p of placed) byColumn.set(p.depth, [...(byColumn.get(p.depth) ?? []), p]);
  for (const column of byColumn.values()) {
    column.sort((a, b) => a.y - b.y);
    for (let i = 1; i < column.length; i++) {
      const prev = column[i - 1]!;
      const min = prev.y + prev.height + SIBLING_GAP;
      if (column[i]!.y < min) column[i]!.y = min;
    }
  }

  return { nodes: placed, links };
}

/** What a learner sees first: Code, its two sides, and their groups. */
export function initialExpanded(root: TreeNode): Set<string> {
  return new Set([root.id, ...root.children.map((side) => side.id)]);
}

/** Every node that has children, for "Expand all". Files stay closed unless asked for. */
export function allExpandable(root: TreeNode, includeFiles: boolean): Set<string> {
  const ids = new Set<string>();
  const walk = (node: TreeNode) => {
    if (!node.children.length) return;
    if (node.kind === "part" && !includeFiles) return;
    ids.add(node.id);
    node.children.forEach(walk);
  };
  walk(root);
  return ids;
}
