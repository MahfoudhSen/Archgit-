import { describe, expect, it } from "vitest";

import { edgesToDraw, focusedNode, MAX_OVERVIEW_EDGES } from "./edge-visibility";

describe("focusedNode", () => {
  it("lets hover take over from a selection, then falls back to it", () => {
    expect(focusedNode("a", "b")).toBe("b");
    expect(focusedNode("a", null)).toBe("a");
    expect(focusedNode(null, null)).toBeNull();
  });
});

describe("edgesToDraw", () => {
  const edge = (id: string, source: string, target: string, relationship: "calls" | "imports", weight = 1) => ({
    id,
    source,
    target,
    relationship,
    weight,
  });
  const imports = (count: number) => Array.from({ length: count }, (_, i) => edge(`i${i}`, `s${i}`, `t${i}`, "imports"));

  it("draws everything on a normal map", () => {
    const edges = [edge("a", "a", "b", "calls"), edge("b", "a", "c", "imports")];
    expect(edgesToDraw(edges, null)).toEqual(edges);
  });

  it("still shows arrows on a large repository made only of imports", () => {
    expect(edgesToDraw(imports(200), null)).toHaveLength(MAX_OVERVIEW_EDGES);
  });

  it("prefers the strongest imports", () => {
    const strong = edge("strong", "x", "y", "imports", 50);
    expect(edgesToDraw([...imports(100), strong], null)).toContain(strong);
  });

  it("never drops non-import arrows", () => {
    const calls = Array.from({ length: 80 }, (_, i) => edge(`c${i}`, "a", "b", "calls"));
    expect(edgesToDraw([...calls, ...imports(10)], null)).toEqual(calls);
  });

  it("always includes the focused part's arrows", () => {
    const edges = imports(100);
    expect(edgesToDraw(edges, "s99")).toContainEqual(edges[99]);
  });
});
