import { describe, expect, it } from "vitest";

import { layoutArchitecture, NODE_WIDTH } from "./layout";

describe("layoutArchitecture", () => {
  it("stacks layers top to bottom and keeps nodes in a row from overlapping", () => {
    const nodes = [
      { id: "db", layer: "data" as const, height: 72 },
      { id: "p1", layer: "frontend" as const, height: 72 },
      { id: "p2", layer: "frontend" as const, height: 150 },
      { id: "api", layer: "api" as const, height: 72 },
    ];
    const { positions, lanes } = layoutArchitecture(nodes, [
      { source: "p1", target: "api" },
      { source: "api", target: "db" },
    ]);
    expect(lanes.map((l) => l.id)).toEqual(["frontend", "api", "data"]);
    expect(positions.get("p1")!.y).toBeLessThan(positions.get("api")!.y);
    expect(positions.get("api")!.y).toBeLessThan(positions.get("db")!.y);
    // The API band starts below the tallest frontend node.
    expect(positions.get("api")!.y).toBeGreaterThan(positions.get("p2")!.y + 150);
    expect(Math.abs(positions.get("p1")!.x - positions.get("p2")!.x)).toBeGreaterThanOrEqual(NODE_WIDTH);
  });

  it("wraps wide layers into rows of five and orders by connections", () => {
    const nodes = Array.from({ length: 7 }, (_, i) => ({ id: `c${i}`, layer: "frontend" as const, height: 72 }));
    const { positions } = layoutArchitecture(nodes, []);
    const ys = new Set([...positions.values()].map((p) => p.y));
    expect(ys.size).toBe(2);

    // b connects to the right-most API node, so it should sit right of a.
    const ordered = layoutArchitecture(
      [
        { id: "a", layer: "frontend", height: 72 },
        { id: "b", layer: "frontend", height: 72 },
        { id: "x", layer: "api", height: 72 },
        { id: "y", layer: "api", height: 72 },
      ],
      [
        { source: "b", target: "x" },
        { source: "a", target: "y" },
      ],
    ).positions;
    expect(Math.sign(ordered.get("a")!.x - ordered.get("b")!.x)).toBe(Math.sign(ordered.get("y")!.x - ordered.get("x")!.x));
  });
});
