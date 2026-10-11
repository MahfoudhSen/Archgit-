import { describe, expect, it } from "vitest";

import { buildCodeTree, FILES_PER_PART, initialExpanded, layoutTree, pathTo } from "./hierarchy";
import type { ArchitectureNode } from "./types";

const part = (id: string, layer: ArchitectureNode["layer"], type: ArchitectureNode["type"], files = 1): ArchitectureNode => ({
  id,
  name: id,
  type,
  layer,
  description: "",
  files: Array.from({ length: files }, (_, i) => `src/${id}/${i}.ts`),
  fileCount: files,
  concepts: [],
});

const nodes = [
  part("home", "frontend", "page"),
  part("button", "frontend", "component", 3),
  part("projects-api", "api", "api"),
  part("ingest", "backend", "service", 12),
  part("db", "data", "database"),
  part("anthropic", "external", "external", 0),
];

describe("buildCodeTree", () => {
  it("splits Code into Frontend and Backend, then groups and parts", () => {
    const tree = buildCodeTree({ nodes });
    expect(tree.name).toBe("Code");
    expect(tree.children.map((s) => s.name)).toEqual(["Frontend", "Backend"]);
    const [frontend, backend] = tree.children;
    expect(frontend!.children.map((g) => g.name)).toEqual(["Pages", "Components"]);
    expect(backend!.children.map((g) => g.name)).toEqual(["API", "Services", "Data", "External services"]);
    expect(tree.fileCount).toBe(1 + 3 + 1 + 12 + 1);
    expect(pathTo(tree, "ingest")).toEqual(["code", "side:backend", "group:backend:service", "ingest"]);
  });

  it("lists a few files per part and counts the rest", () => {
    const tree = buildCodeTree({ nodes });
    const ingest = tree.children[1]!.children[1]!.children[0]!;
    expect(ingest.children).toHaveLength(FILES_PER_PART + 1);
    expect(ingest.children.at(-1)!.name).toBe(`${12 - FILES_PER_PART} more files`);
  });
});

describe("layoutTree", () => {
  it("places only opened branches, left to right, without overlaps", () => {
    const tree = buildCodeTree({ nodes });
    const first = layoutTree(tree, initialExpanded(tree));
    // Code, two sides and six groups.
    expect(first.nodes).toHaveLength(9);
    expect(first.links).toHaveLength(8);

    const open = layoutTree(tree, new Set([...initialExpanded(tree), "group:backend:service", "ingest"]));
    const at = (id: string) => open.nodes.find((p) => p.node.id === id)!;
    expect(at("code").x).toBeLessThan(at("side:backend").x);
    expect(at("side:backend").x).toBeLessThan(at("group:backend:service").x);
    expect(at("ingest").x).toBeLessThan(at("file:ingest:src/ingest/0.ts").x);

    for (const depth of new Set(open.nodes.map((p) => p.depth))) {
      const column = open.nodes.filter((p) => p.depth === depth).sort((a, b) => a.y - b.y);
      for (let i = 1; i < column.length; i++) {
        expect(column[i]!.y).toBeGreaterThanOrEqual(column[i - 1]!.y + column[i - 1]!.height);
      }
    }
  });
});
