import { describe, expect, it } from "vitest";

import { fileCurve, layoutFolders, ROWS_SHOWN, rowPoint } from "./folder-layout";
import { placeEveryFile } from "./all-files";
import { buildFolderGraph } from "./folders";
import type { Architecture, ArchitectureNode } from "./types";

const part = (id: string, files: string[]): ArchitectureNode => ({
  id,
  name: id,
  type: "service",
  layer: "backend",
  description: "",
  files,
  fileCount: files.length,
  concepts: [],
});

const repoFiles = [
  ".github/workflows/ci.yml",
  "README.md",
  "backend/app/api/deps.py",
  "backend/app/api/routes/items.py",
  "backend/app/api/routes/users.py",
  "backend/app/crud.py",
  "backend/app/models.py",
  "backend/tests/test_items.py",
  "frontend/src/client/sdk.ts",
  "frontend/src/routes/index.tsx",
];
const at = (path: string) => repoFiles.indexOf(path);

const arch = {
  nodes: [part("routes", ["backend/app/api/routes/items.py", "backend/app/api/routes/users.py"]), part("crud", ["backend/app/crud.py"])],
  edges: [{ id: "e", source: "routes", target: "crud", relationship: "calls", weight: 1 }],
  repoFiles,
  fileLinks: [
    [at("backend/app/api/routes/items.py"), at("backend/app/crud.py")],
    [at("backend/app/api/routes/users.py"), at("backend/app/crud.py")],
    [at("backend/app/crud.py"), at("backend/app/models.py")],
    [at("backend/tests/test_items.py"), at("backend/app/api/routes/items.py")],
    [at("frontend/src/routes/index.tsx"), at("frontend/src/client/sdk.ts")],
  ],
} as unknown as Architecture;

describe("buildFolderGraph", () => {
  const graph = buildFolderGraph(arch);
  const folder = (dir: string) => graph.folders.find((f) => f.dir === dir);

  it("makes one box for every folder, listing exactly its own files", () => {
    expect(folder("backend/app/api/routes")?.files).toEqual(["backend/app/api/routes/items.py", "backend/app/api/routes/users.py"]);
    expect(folder("backend/app")?.files).toEqual(["backend/app/crud.py", "backend/app/models.py"]);
    expect(folder("")?.files).toEqual(["README.md"]);
    expect(graph.folders.flatMap((f) => f.files).sort()).toEqual([...repoFiles].sort());
  });

  it("keeps which file imports which, both ways", () => {
    expect(graph.imports.get("backend/app/crud.py")).toEqual(["backend/app/models.py"]);
    expect(graph.usedBy.get("backend/app/crud.py")?.sort()).toEqual(["backend/app/api/routes/items.py", "backend/app/api/routes/users.py"]);
    expect(graph.exact).toBe(true);
  });

  it("draws one arrow per pair of folders, counting the imports behind it", () => {
    const edge = graph.edges.find((e) => e.source === "dir:backend/app/api/routes" && e.target === "dir:backend/app");
    expect(edge?.count).toBe(2);
    // Files in the same folder don't make an arrow.
    expect(graph.edges.some((e) => e.source === e.target)).toBe(false);
  });

  it("sorts every folder into one of the five lanes, which are always there", () => {
    const laned = buildFolderGraph(
      placeEveryFile({
        ...arch,
        nodes: [
          ...arch.nodes,
          { ...part("web", ["frontend/src/routes/index.tsx", "frontend/src/client/sdk.ts"]), layer: "frontend" },
          { ...part("db", []), layer: "external", type: "database", name: "PostgreSQL" },
        ],
        edges: [...arch.edges, { id: "q", source: "crud", target: "db", relationship: "queries", weight: 1 }],
      } as Architecture),
    );
    expect(laned.sections.map((s) => s.title)).toEqual(["Frontend", "API", "Backend", "External services", "Docs & setup"]);
    const lane = (dir: string) => laned.sections.find((s) => s.folderIds.includes(`dir:${dir}`))?.lane;
    expect(lane("frontend/src/routes")).toBe("frontend");
    expect(lane("backend/app")).toBe("backend");
    expect(lane("backend/tests")).toBe("backend");
    expect(lane(".github/workflows")).toBe("docs");
    expect(lane("")).toBe("docs");
    expect(laned.sections.find((s) => s.lane === "external")?.serviceIds).toEqual(["ext:db"]);
    expect(laned.edges.some((e) => e.source === "dir:backend/app" && e.target === "ext:db")).toBe(true);
  });

  it("falls back to the parts' connections for maps without file imports", () => {
    const old = buildFolderGraph({ ...arch, fileLinks: undefined } as Architecture);
    expect(old.exact).toBe(false);
    expect(old.edges.some((e) => e.source === "dir:backend/app/api/routes" && e.target === "dir:backend/app")).toBe(true);
  });
});

describe("layoutFolders", () => {
  const graph = buildFolderGraph(arch);
  const layout = layoutFolders(graph);

  it("places every folder inside its section without overlaps", () => {
    const boxes = [...layout.folders.entries()];
    expect(boxes).toHaveLength(graph.folders.length);
    for (const [id, box] of boxes) {
      const section = layout.sections.get(graph.folders.find((f) => f.id === id)!.sectionId)!;
      expect(box.x).toBeGreaterThanOrEqual(section.x);
      expect(box.y + box.height).toBeLessThanOrEqual(section.y + section.height);
      for (const [other, b] of boxes) {
        if (other === id) continue;
        const overlap = box.x < b.x + b.width && b.x < box.x + box.width && box.y < b.y + b.height && b.y < box.y + box.height;
        expect(overlap, `${id} / ${other}`).toBe(false);
      }
    }
  });

  it("draws a file's arrow from its own row", () => {
    const point = rowPoint(layout, "dir:backend/app", "backend/app/models.py", "left")!;
    const box = layout.folders.get("dir:backend/app")!;
    expect(point.y).toBeGreaterThan(box.y);
    expect(point.y).toBeLessThan(box.y + box.height);
    expect(fileCurve(layout, "dir:backend/app/api/routes", "backend/app/api/routes/items.py", "dir:backend/app", "backend/app/crud.py")).toHaveLength(4);
  });

  it("folds very long folders until opened", () => {
    const many = Array.from({ length: 60 }, (_, i) => `data/langs/l${String(i).padStart(2, "0")}.json`);
    const big = buildFolderGraph({ nodes: [], edges: [], repoFiles: many } as unknown as Architecture);
    const closed = layoutFolders(big);
    expect(closed.rows.get("dir:data/langs")).toEqual({ shown: many.slice(0, ROWS_SHOWN), hidden: 60 - ROWS_SHOWN });
    const open = layoutFolders(big, new Set(["dir:data/langs"]));
    expect(open.rows.get("dir:data/langs")?.shown).toHaveLength(60);
  });
});

describe("big repositories", () => {
  it("builds and lays out 5,000 files in well under two seconds", () => {
    const files: string[] = [];
    for (let d = 0; d < 400; d++) for (let f = 0; f < 12; f++) files.push(`${d % 2 ? "frontend" : "backend"}/src/area${d % 40}/mod${d}/file${f}.ts`);
    for (let f = 0; f < 200; f++) files.push(`docs/page${f}.md`);
    const fileLinks = files.slice(0, 4000).map((_, i) => [i, (i * 7 + 3) % 4000] as [number, number]);
    const started = performance.now();
    const graph = buildFolderGraph({ nodes: [], edges: [], repoFiles: files, fileLinks } as unknown as Architecture);
    const layout = layoutFolders(graph);
    const elapsed = performance.now() - started;
    expect(graph.folders.flatMap((f) => f.files)).toHaveLength(5000);
    expect(layout.folders.size).toBe(graph.folders.length);
    expect(elapsed).toBeLessThan(500);
  });

  it("stacks the lanes top to bottom on a phone, at most two folders wide", () => {
    const layout = layoutFolders(buildFolderGraph(arch), new Set(), 1.6, true);
    const lanes = [...layout.sections.values()];
    for (let i = 1; i < lanes.length; i++) expect(lanes[i]!.y).toBeGreaterThan(lanes[i - 1]!.y);
    expect(layout.width).toBeLessThanOrEqual(2 * 264 + 26 + 44);
  });
});
