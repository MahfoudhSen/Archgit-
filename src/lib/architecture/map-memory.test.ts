import { describe, expect, it } from "vitest";

import { recallMap, rememberMap, type MapMemory } from "./map-memory";

const memory: MapMemory = {
  selectedId: "a",
  litId: "b",
  expanded: ["a", "gone"],
  hiddenLayers: ["api"],
  project: null,
  viewport: { x: 1, y: 2, zoom: 0.5 },
};

describe("map memory", () => {
  it("has nothing for a map it hasn't seen", () => {
    expect(recallMap("never-saved", ["a"])).toBeNull();
  });
  it("brings back what was saved", () => {
    rememberMap("one", memory);
    expect(recallMap("one", ["a", "b"])).toEqual({ ...memory, expanded: ["a"] });
  });
  it("drops boxes that no longer exist, keeping the rest", () => {
    rememberMap("two", memory);
    expect(recallMap("two", ["z"])).toEqual({ ...memory, selectedId: null, litId: null, expanded: [] });
  });
  it("keeps projects separate", () => {
    rememberMap("three", memory);
    expect(recallMap("four", ["a"])).toBeNull();
  });
});
