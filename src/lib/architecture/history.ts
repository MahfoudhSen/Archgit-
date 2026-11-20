import { type Architecture, LAYERS } from "./types";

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
export function eraAt(timeline: boolean[] | undefined, i: number, firstStepIsNew = false): Era {
  if (!timeline || timeline[i] === undefined) return "present";
  if (!timeline[i]) return "absent";
  if (i === 0) return firstStepIsNew ? "new" : "present";
  return !timeline[i - 1] ? "new" : "present";
}

/**
 * The order to build the map up in, one part per step: start where users
 * come in (the frontend), then keep adding the part most connected to what's
 * already shown, top layer first. Works for any map, even one pushed in a
 * single commit.
 */
export function walkthroughOrder(architecture: Architecture): string[] {
  const layerRank = new Map(LAYERS.map((layer, i) => [layer.id, i]));
  const rank = (id: string) => layerRank.get(byId.get(id)?.layer ?? "external") ?? LAYERS.length;
  const byId = new Map(architecture.nodes.map((n) => [n.id, n]));
  const links = new Map<string, Set<string>>(architecture.nodes.map((n) => [n.id, new Set()]));
  const incoming = new Map<string, number>(architecture.nodes.map((n) => [n.id, 0]));
  for (const edge of architecture.edges) {
    if (!byId.has(edge.source) || !byId.has(edge.target) || edge.source === edge.target) continue;
    links.get(edge.source)!.add(edge.target);
    links.get(edge.target)!.add(edge.source);
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
  }
  const degree = (id: string) => links.get(id)?.size ?? 0;
  const shown = new Set<string>();
  const order: string[] = [];
  const better = (a: string, b: string, score: (id: string) => number) =>
    rank(a) - rank(b) || score(b) - score(a) || (byId.get(a)!.name < byId.get(b)!.name ? -1 : 1);

  while (order.length < architecture.nodes.length) {
    const remaining = architecture.nodes.map((n) => n.id).filter((id) => !shown.has(id));
    const touching = remaining.filter((id) => [...links.get(id)!].some((other) => shown.has(other)));
    const shownLinks = (id: string) => [...links.get(id)!].filter((other) => shown.has(other)).length;
    const pick = touching.length
      ? // Next to what's shown: closest to the top, with the most links into it.
        touching.sort((a, b) => better(a, b, shownLinks))[0]!
      : // A fresh start: an entry point (nothing calls it) near the top, with the most links.
        remaining.sort((a, b) => (incoming.get(a)! === 0 ? 0 : 1) - (incoming.get(b)! === 0 ? 0 : 1) || better(a, b, degree))[0]!;
    shown.add(pick);
    order.push(pick);
  }
  return order;
}

/** A timeline with one step per part, so the map's history view can play the walkthrough. */
export function walkthroughTimeline(architecture: Architecture, order = walkthroughOrder(architecture)): MapTimeline {
  const step = new Map(order.map((id, i) => [id, i]));
  const points = order.length;
  const nodes = new Map(architecture.nodes.map((n) => [n.id, Array.from({ length: points }, (_, i) => i >= (step.get(n.id) ?? 0))]));
  const edges = new Map(
    architecture.edges.map((e) => [
      e.id,
      Array.from({ length: points }, (_, i) => i >= (step.get(e.source) ?? 0) && i >= (step.get(e.target) ?? 0)),
    ]),
  );
  return { nodes, edges };
}

/**
 * Where a part lives, in one short line: its only file, or the folder all its
 * files share ("app/api/orders/"). Long paths keep their end, which names it.
 */
export function mainPath(files: string[], max = 30): string | null {
  if (!files.length) return null;
  let path: string;
  if (files.length === 1) {
    path = files[0]!;
  } else {
    const split = files.map((f) => f.split("/").slice(0, -1));
    const shared: string[] = [];
    for (let i = 0; split.every((parts) => parts[i] !== undefined && parts[i] === split[0]![i]); i++) shared.push(split[0]![i]!);
    path = shared.length ? `${shared.join("/")}/` : "(several folders)";
  }
  if (path.length <= max) return path;
  const parts = path.replace(/\/$/, "").split("/");
  const tail: string[] = [];
  for (let i = parts.length - 1; i >= 0; i--) {
    const next = [parts[i]!, ...tail].join("/");
    if (next.length + 2 > max && tail.length) break;
    tail.unshift(parts[i]!);
  }
  return `…/${tail.join("/")}${path.endsWith("/") ? "/" : ""}`;
}

/** The side of the app a part is on, and what kind of part it is, without repeating a word: "Frontend page", "API". */
export function sideAndKind(layerName: string, kindLabel: string): { side: string; kind: string | null } {
  const a = layerName.toLowerCase();
  const b = kindLabel.toLowerCase();
  if (a === b || a.startsWith(b) || b.startsWith(a)) return { side: layerName, kind: null };
  return { side: layerName, kind: kindLabel };
}
