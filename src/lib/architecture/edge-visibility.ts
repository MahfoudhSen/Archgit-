import type { ArchitectureEdge } from "./types";

/** Above this many connections, drawing shared-helper links too makes the overview unreadable. */
export const MAX_EDGES_FOR_FULL_OVERVIEW = 60;

/**
 * Hovering always previews a part, even while another is selected, so the map
 * keeps responding after the first click.
 */
export function focusedNode(selectedId: string | null, hoveredId: string | null): string | null {
  return hoveredId ?? selectedId;
}

/** The connections to draw. Busy maps show shared-helper links for the focused part only. */
export function edgesToDraw<T extends Pick<ArchitectureEdge, "source" | "target" | "relationship">>(
  edges: T[],
  focusId: string | null,
): T[] {
  if (edges.length <= MAX_EDGES_FOR_FULL_OVERVIEW) return edges;
  return edges.filter((edge) => edge.relationship !== "imports" || edge.source === focusId || edge.target === focusId);
}
