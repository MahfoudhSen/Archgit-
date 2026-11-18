import type { Architecture } from "./types";

/**
 * Turns "which files existed when" into "which parts and connections existed
 * when", for the map's time slider. Runs in the browser.
 */

export type Era = "absent" | "new" | "present";

/** Every file the history needs to look up for this map. */
export function historyPaths(architecture: Architecture): string[] {
  const paths = new Set<string>();
  for (const node of architecture.nodes) for (const file of node.files) paths.add(file);
  for (const edge of architecture.edges) if (edge.evidence) paths.add(edge.evidence);
  return [...paths];
}

export type MapTimeline = {
  /** For each point, whether each part existed. */
  nodes: Map<string, boolean[]>;
  edges: Map<string, boolean[]>;
};

export function mapTimeline(architecture: Architecture, files: Record<string, string>, points: number): MapTimeline {
  const at = (path: string, i: number) => files[path]?.[i] === "1";
  const nodes = new Map<string, boolean[]>();
  const withFiles = architecture.nodes.filter((n) => n.files.some((f) => f in files));
  for (const node of withFiles) {
    nodes.set(
      node.id,
      Array.from({ length: points }, (_, i) => node.files.some((f) => at(f, i))),
    );
  }
  // Parts without files of their own (outside services, README sections) appear
  // once something they connect to does.
  for (const node of architecture.nodes) {
    if (nodes.has(node.id)) continue;
    const neighbours = architecture.edges
      .flatMap((e) => (e.source === node.id ? [e.target] : e.target === node.id ? [e.source] : []))
      .map((id) => nodes.get(id))
      .filter((v): v is boolean[] => Boolean(v));
    nodes.set(
      node.id,
      Array.from({ length: points }, (_, i) => (neighbours.length ? neighbours.some((n) => n[i]) : true)),
    );
  }
  const edges = new Map<string, boolean[]>();
  for (const edge of architecture.edges) {
    const source = nodes.get(edge.source);
    const target = nodes.get(edge.target);
    edges.set(
      edge.id,
      Array.from(
        { length: points },
        (_, i) => Boolean(source?.[i] && target?.[i]) && (!edge.evidence || !(edge.evidence in files) || at(edge.evidence, i)),
      ),
    );
  }
  return { nodes, edges };
}

/** Whether a part or connection is missing, just appeared, or was already there at point i. */
export function eraAt(timeline: boolean[] | undefined, i: number): Era {
  if (!timeline || timeline[i] === undefined) return "present";
  if (!timeline[i]) return "absent";
  return i > 0 && !timeline[i - 1] ? "new" : "present";
}
