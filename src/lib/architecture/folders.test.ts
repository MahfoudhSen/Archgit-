import { describe, expect, it } from "vitest";

import { folderArchitecture, folderUnits } from "./folders";
import type { Architecture, ArchitectureNode } from "./types";

const part = (id: string, files: string[], extra: Partial<ArchitectureNode> = {}): ArchitectureNode => ({
  id,
  name: id,
  type: "service",
  layer: "backend",
  description: "",
  files,
  fileCount: files.length,
  concepts: [],
  ...extra,
});

const repoFiles = [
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
  version: 1,
  generatedAt: "",
  commitSha: null,
  snapshotId: null,
  source: "static",
  layers: [],
  stats: { filesMapped: 0, filesParsed: 0, importsResolved: 0 },
  nodes: [
    part("routes", ["backend/app/api/routes/items.py", "backend/app/api/routes/users.py"], { type: "api", layer: "api" }),
    part("crud", ["backend/app/crud.py", "backend/app/models.py"]),
    part("db", [], { layer: "external", type: "database", name: "PostgreSQL" }),
  ],
  edges: [{ id: "e", source: "crud", target: "db", relationship: "queries", weight: 2 }],
  repoFiles,
  fileLinks: [
    [at("backend/app/api/routes/items.py"), at("backend/app/crud.py")],
    [at("backend/app/api/routes/users.py"), at("backend/app/crud.py")],
    [at("backend/tests/test_items.py"), at("backend/app/api/routes/items.py")],
    [at("frontend/src/routes/index.tsx"), at("frontend/src/client/sdk.ts")],
  ],
} as unknown as Architecture;

describe("folderArchitecture", () => {
  const folders = folderArchitecture(arch);
  const box = (dir: string) => folders.nodes.find((n) => n.id === `dir:${dir}`);

  it("makes one box per folder holding exactly that folder's files", () => {
    expect(box("backend/app/api/routes")?.files).toEqual(["backend/app/api/routes/items.py", "backend/app/api/routes/users.py"]);
    expect(box("backend/app")?.files).toEqual(["backend/app/crud.py", "backend/app/models.py"]);
    expect(box("")?.files).toEqual(["README.md"]);
    const all = folders.nodes.flatMap((n) => n.files).sort();
    expect(all).toEqual([...repoFiles].sort());
  });

  it("draws an arrow wherever one folder's code uses another's, counting the links", () => {
    const edge = (from: string, to: string) => folders.edges.find((e) => e.source === `dir:${from}` && e.target === `dir:${to}`);
    expect(edge("backend/app/api/routes", "backend/app")?.weight).toBe(2);
    expect(edge("backend/tests", "backend/app/api/routes")).toBeDefined();
    expect(edge("frontend/src/routes", "frontend/src/client")).toBeDefined();
  });

  it("keeps outside services, joined to the folder that uses them", () => {
    expect(folders.nodes.some((n) => n.id === "db")).toBe(true);
    expect(folders.edges.some((e) => e.source === "dir:backend/app" && e.target === "db")).toBe(true);
  });

  it("says what each folder is part of", () => {
    expect(box("backend/app/api/routes")?.layer).toBe("api");
    expect(box("backend/app")?.description).toContain("crud");
  });

  it("falls back to the parts' connections when a map has no file links", () => {
    const old = folderArchitecture({ ...arch, fileLinks: undefined, edges: [{ id: "x", source: "routes", target: "crud", relationship: "calls", weight: 1 }] } as Architecture);
    expect(old.edges.some((e) => e.source === "dir:backend/app/api/routes" && e.target === "dir:backend/app")).toBe(true);
  });
});

describe("folderUnits", () => {
  it("folds the deepest, smallest folders into their parents to stay within the budget", () => {
    const units = folderUnits(["a/b/c/x.ts", "a/b/y.ts", "a/z.ts", "q/w.ts"], 3);
    expect([...units.keys()].sort()).toEqual(["a", "a/b", "q"]);
    expect(units.get("a/b")).toEqual(["a/b/y.ts", "a/b/c/x.ts"]);
  });
});

describe("folder sections", () => {
  it("groups folders by their top folder, with dot folders and top files together", () => {
    const files = ["backend/a.py", "backend/app/b.py", "frontend/src/c.ts", "frontend/d.ts", "img/logo.png", ".github/workflows/ci.yml", "README.md"];
    const map = folderArchitecture({ nodes: [], edges: [], repoFiles: files } as unknown as Architecture);
    const group = (dir: string) => map.nodes.find((n) => n.id === `dir:${dir}`)?.group;
    expect(group("backend")).toBe("Backend");
    expect(group("backend/app")).toBe("Backend");
    expect(group("frontend/src")).toBe("Frontend");
    expect(group(".github/workflows")).toBe("Project files");
    expect(group("img")).toBe("Project files");
    expect(group("")).toBe("Project files");
  });
});
