/**
 * What the map remembers while someone moves between tabs, so coming back
 * continues where they left off. It lives in memory for the browser session,
 * which also keeps the server and browser's first render identical.
 */
export type MapMemory = {
  selectedId: string | null;
  litId: string | null;
  expanded: string[];
  hiddenLayers: string[];
  /** The project being shown when a repository holds several; null means all of them. */
  project: string | null;
  viewport: { x: number; y: number; zoom: number } | null;
  /** Sections showing all their parts. */
  openSections?: string[];
  /** The section opened on its own, if any. */
  focusSection?: string | null;
};

const memories = new Map<string, MapMemory>();

export function rememberMap(key: string, memory: MapMemory): void {
  memories.set(key, memory);
}

/** Saved state for this map, without anything that no longer exists in it. */
export function recallMap(key: string, nodeIds: Iterable<string>): MapMemory | null {
  const memory = memories.get(key);
  if (!memory) return null;
  const ids = new Set(nodeIds);
  return {
    ...memory,
    selectedId: memory.selectedId && ids.has(memory.selectedId) ? memory.selectedId : null,
    litId: memory.litId && ids.has(memory.litId) ? memory.litId : null,
    expanded: memory.expanded.filter((id) => ids.has(id)),
  };
}
