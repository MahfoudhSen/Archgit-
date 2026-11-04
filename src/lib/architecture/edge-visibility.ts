import type { ArchitectureEdge } from "./types";

/** Past this many arrows the overview stops being readable. */
export const MAX_OVERVIEW_EDGES = 60;

/**
 * Hovering always previews a part, even while another is selected, so the map
 * keeps responding after the first click.
 */
export function focusedNode(selectedId: string | null, hoveredId: string | null): string | null {
  return hoveredId ?? selectedId;
}

/**
 * The arrows to draw. Everything except shared-helper imports always shows, and
 * so does anything touching the focused part. Imports fill the remaining room,
 * strongest first, so a repository made mostly of imports still shows arrows.
 */
export function edgesToDraw<T extends Pick<ArchitectureEdge, "id" | "source" | "target" | "relationship" | "weight">>(
  edges: T[],
  focusId: string | null,
): T[] {
  if (edges.length <= MAX_OVERVIEW_EDGES) return edges;
  const isRequired = (edge: T) => edge.relationship !== "imports" || edge.source === focusId || edge.target === focusId;
  const room = Math.max(0, MAX_OVERVIEW_EDGES - edges.filter(isRequired).length);
  const strongest = edges
    .filter((edge) => !isRequired(edge))
    .sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id))
    .slice(0, room);
  const kept = new Set(strongest.map((edge) => edge.id));
  return edges.filter((edge) => isRequired(edge) || kept.has(edge.id));
}
