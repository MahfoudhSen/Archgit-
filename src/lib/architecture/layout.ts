import dagre from "@dagrejs/dagre";

import type { Overview, OverviewEdge } from "./overview";

/**
 * Places the overview in two passes, with a layered layout (dagre, the engine
 * behind Mermaid's flowcharts and so GitDiagram's diagrams):
 *
 * 1. Each section on its own: its parts flow top to bottom from what calls to
 *    what is called, ordered to keep its arrows from crossing, with routes
 *    that bend around its boxes. Parts with no arrows between them wrap into
 *    rows, so a section stays compact.
 * 2. The sections as blocks, together with outside services: arranged top to
 *    bottom by how they call each other (screens above servers above data).
 *
 * Arrows between sections are smooth curves from box to box.
 */

export const PART_WIDTH = 216;
export const PART_HEIGHT = 70;
export const MORE_HEIGHT = 58;
/** Space above a section's parts for its title. */
export const SECTION_HEADER = 34;
const SECTION_PAD = 18;
/** Loose parts per row inside a section. */
const ROW = 3;

export type Box = { x: number; y: number; width: number; height: number };
export type Point = { x: number; y: number };
export type Route = {
  points: Point[];
  /** Where the label sits, when labels have room; null otherwise. */
  label: Point | null;
  /** Points are a cubic curve (start, two controls, end) instead of a polyline. */
  curve?: boolean;
};

export type DiagramLayout = {
  /** Top-left corner and size of every box. */
  boxes: Map<string, Box>;
  sections: Map<string, Box>;
  edges: Map<string, Route>;
  bounds: Box;
};

/** Rough width of an arrow label, so the layout leaves room for it. */
function labelWidth(text: string): number {
  return Math.ceil(text.length * 6.4) + 14;
}

const boxHeight = (id: string) => (id.startsWith("more:") ? MORE_HEIGHT : PART_HEIGHT);

type Placed = { boxes: Map<string, Box>; routes: Map<string, Route>; width: number; height: number };

/** One section's parts and inside arrows, relative to the section's top-left corner. */
function placeSection(memberIds: string[], inside: OverviewEdge[], labels: boolean): Placed {
  const g = new dagre.graphlib.Graph({ multigraph: false });
  g.setGraph({ rankdir: "TB", nodesep: 22, ranksep: labels ? 40 : 46, edgesep: 12, marginx: 0, marginy: 0 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const id of memberIds) g.setNode(id, { width: PART_WIDTH, height: boxHeight(id) });
  for (const edge of inside) {
    g.setEdge(edge.source, edge.target, {
      weight: edge.dashed ? 1 : 3,
      minlen: 1,
      ...(labels ? { width: labelWidth(edge.label), height: 18, labelpos: "c" } : {}),
    });
  }
  // Parts with no arrows between them stack in rows instead of one long line.
  const linked = new Set(inside.flatMap((e) => [e.source, e.target]));
  const loose = memberIds.filter((id) => !linked.has(id));
  for (let i = ROW; i < loose.length; i++) g.setEdge(loose[i - ROW]!, loose[i]!, { weight: 0, minlen: 1 });
  dagre.layout(g);

  const offsetX = SECTION_PAD;
  const offsetY = SECTION_PAD + SECTION_HEADER;
  const boxes = new Map<string, Box>();
  let right = 0;
  let bottom = 0;
  for (const id of memberIds) {
    const n = g.node(id);
    const box = { x: n.x - n.width / 2 + offsetX, y: n.y - n.height / 2 + offsetY, width: n.width, height: n.height };
    boxes.set(id, box);
    right = Math.max(right, box.x + box.width);
    bottom = Math.max(bottom, box.y + box.height);
  }
  const routes = new Map<string, Route>();
  for (const edge of inside) {
    const placed = g.edge(edge.source, edge.target) as { points?: Point[]; x?: number; y?: number } | undefined;
    if (!placed?.points?.length) continue;
    routes.set(edge.id, {
      points: placed.points.map((p) => ({ x: p.x + offsetX, y: p.y + offsetY })),
      label: labels && placed.x !== undefined && placed.y !== undefined ? { x: placed.x + offsetX, y: placed.y + offsetY } : null,
    });
    // Labels can sit outside the boxes' extent.
    if (labels && placed.x !== undefined) right = Math.max(right, placed.x + offsetX + labelWidth(edge.label) / 2);
  }
  return { boxes, routes, width: right + SECTION_PAD, height: bottom + SECTION_PAD };
}

/**
 * Lays the sections out top to bottom and left to right, and keeps whichever
 * fits the map window at the larger size, so text stays as readable as it can.
 */
export function layoutDiagram(overview: Overview, options: { labels: boolean; aspect?: number }): DiagramLayout {
  try {
    return bestLayout(overview, options);
  } catch (error) {
    // A layout problem must never take the page down: fall back to a plain grid.
    console.error("Map layout failed; showing a simple grid", error);
    return gridLayout(overview);
  }
}

function bestLayout(overview: Overview, options: { labels: boolean; aspect?: number }): DiagramLayout {
  const aspect = options.aspect ?? 1.5;
  const tall = layoutWith(overview, options.labels, "TB");
  if (overview.sections.length + overview.nodes.filter((n) => !n.sectionId).length < 3) return tall;
  const wide = layoutWith(overview, options.labels, "LR");
  // How large the diagram can be drawn in a window of this shape.
  const scale = (l: DiagramLayout) => Math.min(aspect / l.bounds.width, 1 / l.bounds.height);
  return scale(wide) > scale(tall) * 1.08 ? wide : tall;
}

function layoutWith(overview: Overview, labels: boolean, direction: "TB" | "LR"): DiagramLayout {
  const options = { labels };
  const sectionOf = new Map(overview.nodes.map((n) => [n.id, n.sectionId]));
  const unitOf = (id: string) => sectionOf.get(id) ?? `node:${id}`;
  const primary = overview.edges.filter((e) => e.primary);

  // Pass 1: each section on its own.
  const placedSections = new Map<string, Placed>();
  for (const section of overview.sections) {
    const members = overview.nodes.filter((n) => n.sectionId === section.id).map((n) => n.id);
    if (!members.length) continue;
    const inside = primary.filter((e) => sectionOf.get(e.source) === section.id && sectionOf.get(e.target) === section.id);
    placedSections.set(section.id, placeSection(members, inside, options.labels));
  }

  // Pass 2: sections and outside services as blocks.
  const top = new dagre.graphlib.Graph({ multigraph: false });
  top.setGraph({ rankdir: direction, nodesep: 56, ranksep: direction === "TB" ? 84 : 110, marginx: 0, marginy: 0 });
  top.setDefaultEdgeLabel(() => ({}));
  for (const [id, placed] of placedSections) top.setNode(id, { width: placed.width, height: placed.height });
  for (const node of overview.nodes) if (!node.sectionId) top.setNode(`node:${node.id}`, { width: PART_WIDTH, height: boxHeight(node.id) });
  const weights = new Map<string, number>();
  for (const edge of overview.edges) {
    const from = unitOf(edge.source);
    const to = unitOf(edge.target);
    if (from === to) continue;
    const key = `${from}\u0000${to}`;
    // Main arrows count most in deciding which block sits above which.
    weights.set(key, (weights.get(key) ?? 0) + (edge.primary ? 3 : 1) * edge.count);
  }
  // Sections always read top to bottom in their set order (screens, then
  // servers, then data and shared code); outside services sit below whatever
  // uses them.
  const order = new Map(overview.sections.map((s, i) => [s.id, i]));
  const merged = new Map<string, { from: string; to: string; weight: number }>();
  for (const [key, weight] of weights) {
    let [from, to] = key.split("\u0000") as [string, string];
    const a = order.get(from);
    const b = order.get(to);
    if ((a !== undefined && b !== undefined && a > b) || (a === undefined && b !== undefined)) [from, to] = [to, from];
    const id = `${from}\u0000${to}`;
    merged.set(id, { from, to, weight: (merged.get(id)?.weight ?? 0) + weight });
  }
  for (const { from, to, weight } of merged.values()) top.setEdge(from, to, { weight, minlen: 1 });
  // Sections with no arrows between them still keep their order.
  for (let i = 1; i < overview.sections.length; i++) {
    const above = overview.sections[i - 1]!.id;
    const below = overview.sections[i]!.id;
    if (placedSections.has(above) && placedSections.has(below) && !top.hasEdge(above, below) && !top.hasEdge(below, above)) {
      top.setEdge(above, below, { weight: 0, minlen: 1 });
    }
  }
  dagre.layout(top);

  const boxes = new Map<string, Box>();
  const sections = new Map<string, Box>();
  const edges = new Map<string, Route>();
  for (const [id, placed] of placedSections) {
    const n = top.node(id);
    const x = n.x - n.width / 2;
    const y = n.y - n.height / 2;
    sections.set(id, { x, y, width: placed.width, height: placed.height });
    for (const [boxId, box] of placed.boxes) boxes.set(boxId, { ...box, x: box.x + x, y: box.y + y });
    for (const [edgeId, route] of placed.routes) {
      edges.set(edgeId, {
        points: route.points.map((p) => ({ x: p.x + x, y: p.y + y })),
        label: route.label ? { x: route.label.x + x, y: route.label.y + y } : null,
      });
    }
  }
  for (const node of overview.nodes) {
    if (node.sectionId) continue;
    const n = top.node(`node:${node.id}`);
    boxes.set(node.id, { x: n.x - n.width / 2, y: n.y - n.height / 2, width: n.width, height: n.height });
  }

  // Arrows between blocks, and arrows drawn only on demand.
  for (const edge of overview.edges) {
    if (edges.has(edge.id)) continue;
    const from = boxes.get(edge.source);
    const to = boxes.get(edge.target);
    if (!from || !to) continue;
    const points = curveBetween(from, to);
    edges.set(edge.id, { points, curve: true, label: options.labels && edge.primary ? bezierPoint(points, 0.5) : null });
  }

  const all = [...boxes.values(), ...sections.values()];
  const minX = Math.min(...all.map((b) => b.x), 0);
  const minY = Math.min(...all.map((b) => b.y), 0);
  const maxX = Math.max(...all.map((b) => b.x + b.width), 0);
  const maxY = Math.max(...all.map((b) => b.y + b.height), 0);
  return { boxes, sections, edges, bounds: { x: minX, y: minY, width: maxX - minX, height: maxY - minY } };
}

/**
 * A smooth curve between two boxes: out of the bottom and into the top when
 * one is below the other, otherwise out of a side, so it never cuts through
 * either box.
 */
export function curveBetween(from: Box, to: Box): Point[] {
  const fromCenter = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const toCenter = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
  if (to.y >= from.y + from.height + 8 || to.y + to.height + 8 <= from.y) {
    const down = to.y > from.y;
    const start = { x: fromCenter.x, y: down ? from.y + from.height : from.y };
    const end = { x: toCenter.x, y: down ? to.y : to.y + to.height };
    const pull = Math.max(40, Math.abs(end.y - start.y) / 2);
    return [start, { x: start.x, y: start.y + (down ? pull : -pull) }, { x: end.x, y: end.y - (down ? pull : -pull) }, end];
  }
  const right = to.x > from.x;
  const start = { x: right ? from.x + from.width : from.x, y: fromCenter.y };
  const end = { x: right ? to.x : to.x + to.width, y: toCenter.y };
  const pull = Math.max(40, Math.abs(end.x - start.x) / 2);
  return [start, { x: start.x + (right ? pull : -pull), y: start.y }, { x: end.x - (right ? pull : -pull), y: end.y }, end];
}

/** A point on a cubic curve. */
export function bezierPoint([a, b, c, d]: Point[], t: number): Point {
  const u = 1 - t;
  return {
    x: u * u * u * a!.x + 3 * u * u * t * b!.x + 3 * u * t * t * c!.x + t * t * t * d!.x,
    y: u * u * u * a!.y + 3 * u * u * t * b!.y + 3 * u * t * t * c!.y + t * t * t * d!.y,
  };
}

/** The SVG path for a route: a cubic curve, or straight runs with rounded bends. */
export function routePath(points: Point[], curve = false, radius = 14): string {
  if (points.length < 2) return "";
  if (curve && points.length === 4) {
    const [a, b, c, d] = points as [Point, Point, Point, Point];
    return `M${a.x},${a.y} C${b.x},${b.y} ${c.x},${c.y} ${d.x},${d.y}`;
  }
  if (points.length === 2) return `M${points[0]!.x},${points[0]!.y} L${points[1]!.x},${points[1]!.y}`;
  let d = `M${points[0]!.x},${points[0]!.y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1]!;
    const here = points[i]!;
    const next = points[i + 1]!;
    const inLen = Math.hypot(here.x - prev.x, here.y - prev.y);
    const outLen = Math.hypot(next.x - here.x, next.y - here.y);
    const r = Math.min(radius, inLen / 2, outLen / 2);
    const a = { x: here.x - ((here.x - prev.x) / (inLen || 1)) * r, y: here.y - ((here.y - prev.y) / (inLen || 1)) * r };
    const b = { x: here.x + ((next.x - here.x) / (outLen || 1)) * r, y: here.y + ((next.y - here.y) / (outLen || 1)) * r };
    d += ` L${a.x},${a.y} Q${here.x},${here.y} ${b.x},${b.y}`;
  }
  const last = points[points.length - 1]!;
  return `${d} L${last.x},${last.y}`;
}

/** Every box in rows of four, each section's parts together, with straight arrows. */
export function gridLayout(overview: Overview): DiagramLayout {
  const boxes = new Map<string, Box>();
  const sections = new Map<string, Box>();
  const edges = new Map<string, Route>();
  const units = [...overview.sections.map((s) => ({ id: s.id as string | null, ids: overview.nodes.filter((n) => n.sectionId === s.id).map((n) => n.id) })), { id: null, ids: overview.nodes.filter((n) => !n.sectionId).map((n) => n.id) }];
  let y = 0;
  for (const unit of units) {
    if (!unit.ids.length) continue;
    const top = y;
    y += unit.id ? SECTION_HEADER + SECTION_PAD : 0;
    unit.ids.forEach((id, i) => {
      if (i > 0 && i % 4 === 0) y += PART_HEIGHT + 24;
      boxes.set(id, { x: SECTION_PAD + (i % 4) * (PART_WIDTH + 24), y, width: PART_WIDTH, height: boxHeight(id) });
    });
    y += PART_HEIGHT + SECTION_PAD;
    if (unit.id) sections.set(unit.id, { x: 0, y: top, width: SECTION_PAD * 2 + Math.min(4, unit.ids.length) * (PART_WIDTH + 24) - 24, height: y - top });
    y += 48;
  }
  for (const edge of overview.edges) {
    const from = boxes.get(edge.source);
    const to = boxes.get(edge.target);
    if (from && to) edges.set(edge.id, { points: curveBetween(from, to), curve: true, label: null });
  }
  const width = Math.max(...[...sections.values(), ...boxes.values()].map((b) => b.x + b.width), 0);
  return { boxes, sections, edges, bounds: { x: 0, y: 0, width, height: y } };
}
