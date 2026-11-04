import { describe, expect, it } from "vitest";

import { edgesToDraw, focusedNode, MAX_EDGES_FOR_FULL_OVERVIEW } from "./edge-visibility";

describe("focusedNode", () => {
  it("lets hover take over from a selection, then falls back to it", () => {
    expect(focusedNode("a", "b")).toBe("b");
    expect(focusedNode("a", null)).toBe("a");
    expect(focusedNode(null, null)).toBeNull();
  });
});

describe("edgesToDraw", () => {
  const edge = (source: string, target: string, relationship: "calls" | "imports") => ({ source, target, relationship });

  it("draws every arrow on a normal map, including shared-helper links", () => {
    const edges = [edge("a", "b", "calls"), edge("a", "c", "imports")];
    expect(edgesToDraw(edges, null)).toEqual(edges);
  });

  it("keeps a map of only import links from having no arrows", () => {
    const edges = [edge("a", "b", "imports"), edge("b", "c", "imports")];
    expect(edgesToDraw(edges, null)).toHaveLength(2);
  });

  it("on a busy map shows helper links only for the focused part", () => {
    const edges = [
      ...Array.from({ length: MAX_EDGES_FOR_FULL_OVERVIEW }, () => edge("x", "y", "imports")),
      edge("a", "b", "imports"),
      edge("c", "d", "calls"),
    ];
    expect(edgesToDraw(edges, null)).toEqual([edge("c", "d", "calls")]);
    expect(edgesToDraw(edges, "a")).toEqual([edge("a", "b", "imports"), edge("c", "d", "calls")]);
  });
});
