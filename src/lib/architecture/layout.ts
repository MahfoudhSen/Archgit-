import { LAYERS, type LayerId } from "./types";

/**
 * Layered layout for the architecture map: one band per layer, top to bottom
 * (frontend, API, backend, data, external), like the diagram in spec 5.
 * Within a band, nodes are ordered by the average position of the nodes
 * they connect to, which keeps most edges short and uncrossed.
 */

export type LayoutNode = { id: string; layer: LayerId; height: number };
export type LayoutEdge = { source: string; target: string };

export type LayoutResult = {
  positions: Map<string, { x: number; y: number }>;
  lanes: { id: LayerId; name: string; y: number; height: number }[];
  width: number;
};

export const NODE_WIDTH = 208;
const GAP_X = 40;
const GAP_Y = 64;
const ROW_GAP_Y = 32;
const MAX_PER_ROW = 5;
const LANE_PADDING = 24;

export function layoutArchitecture(nodes: LayoutNode[], edges: LayoutEdge[], sweeps = 4): LayoutResult {
  const neighbors = new Map<string, string[]>();
  for (const node of nodes) neighbors.set(node.id, []);
  for (const edge of edges) {
    if (!neighbors.has(edge.source) || !neighbors.has(edge.target)) continue;
    neighbors.get(edge.source)!.push(edge.target);
    neighbors.get(edge.target)!.push(edge.source);
  }

  // Bands, each split into rows of at most MAX_PER_ROW nodes.
  const byLayer = LAYERS.map((layer) => ({ layer, nodes: nodes.filter((n) => n.layer === layer.id) })).filter(
    (band) => band.nodes.length > 0,
  );

  // Order within each band by barycenter, sweeping down and up a few times.
  const xOf = new Map<string, number>();
  const placeBand = (band: LayoutNode[]) => {
    const rows = Math.ceil(band.length / MAX_PER_ROW);
    band.forEach((node, index) => {
      const row = Math.floor(index / MAX_PER_ROW);
      const inRow = row === rows - 1 ? band.length - row * MAX_PER_ROW : MAX_PER_ROW;
      const column = index % MAX_PER_ROW;
      xOf.set(node.id, (column - (inRow - 1) / 2) * (NODE_WIDTH + GAP_X));
    });
  };
  for (const band of byLayer) placeBand(band.nodes);

  const order = (band: LayoutNode[]) => {
    const scored = band.map((node, index) => {
      const xs = neighbors
        .get(node.id)!
        .filter((id) => !band.some((n) => n.id === id))
        .map((id) => xOf.get(id)!);
      const score = xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : xOf.get(node.id)!;
      return { node, score, index };
    });
    scored.sort((a, b) => a.score - b.score || a.index - b.index);
    return scored.map((s) => s.node);
  };
  for (let sweep = 0; sweep < sweeps; sweep++) {
    const sequence = sweep % 2 === 0 ? byLayer : [...byLayer].reverse();
    for (const band of sequence) {
      band.nodes = order(band.nodes);
      placeBand(band.nodes);
    }
  }

  // Vertical placement: each row as tall as its tallest node.
  const positions = new Map<string, { x: number; y: number }>();
  const lanes: LayoutResult["lanes"] = [];
  let y = 0;
  let width = 0;
  for (const band of byLayer) {
    const laneTop = y;
    for (let start = 0; start < band.nodes.length; start += MAX_PER_ROW) {
      const row = band.nodes.slice(start, start + MAX_PER_ROW);
      const height = Math.max(...row.map((n) => n.height));
      for (const node of row) positions.set(node.id, { x: xOf.get(node.id)! - NODE_WIDTH / 2, y: y + LANE_PADDING });
      width = Math.max(width, row.length * NODE_WIDTH + (row.length - 1) * GAP_X);
      y += height + ROW_GAP_Y;
    }
    y += LANE_PADDING * 2 - ROW_GAP_Y;
    lanes.push({ id: band.layer.id, name: band.layer.name, y: laneTop, height: y - laneTop });
    y += GAP_Y - LANE_PADDING;
  }

  return { positions, lanes, width };
}
