import { describe, expect, it } from "vitest";

import { placeEveryFile } from "./all-files";
import { buildFolderGraph } from "./folders";
import { requestTour } from "./tour";
import type { Architecture, ArchitectureNode } from "./types";

const part = (id: string, extra: Partial<ArchitectureNode>): ArchitectureNode => ({
  id,
  name: id,
  type: "service",
  layer: "backend",
  description: "",
  files: [],
  fileCount: 0,
  concepts: [],
  ...extra,
});

const files = [
  "frontend/src/routes/items.tsx",
  "frontend/src/routes/login.tsx",
  "backend/app/api/routes/items.py",
  "backend/app/api/routes/login.py",
  "backend/app/crud.py",
  "backend/app/core/db.py",
];
const at = (path: string) => files.indexOf(path);

const arch = {
  repoFiles: files,
  fileLinks: [
    [at("backend/app/api/routes/items.py"), at("backend/app/crud.py")],
    [at("backend/app/crud.py"), at("backend/app/core/db.py")],
  ],
  nodes: [
    part("items-page", { name: "Items", type: "page", layer: "frontend", files: ["frontend/src/routes/items.tsx"] }),
    part("login-page", { name: "Login", type: "page", layer: "frontend", files: ["frontend/src/routes/login.tsx"] }),
    part("items-api", { name: "Items API", type: "api", layer: "api", files: ["backend/app/api/routes/items.py"] }),
    part("login-api", { name: "Login API", type: "api", layer: "api", files: ["backend/app/api/routes/login.py"] }),
    part("crud", { name: "Core services", description: "Business logic for the app.", files: ["backend/app/crud.py"] }),
    part("db-client", { name: "Database client", type: "model", layer: "data", files: ["backend/app/core/db.py"] }),
    part("postgres", { name: "PostgreSQL", type: "database", layer: "data" }),
  ],
  edges: [
    { id: "1", source: "items-api", target: "crud", relationship: "uses", weight: 1 },
    { id: "2", source: "crud", target: "db-client", relationship: "queries", weight: 1 },
    { id: "3", source: "db-client", target: "postgres", relationship: "queries", weight: 1 },
  ],
} as unknown as Architecture;

describe("requestTour", () => {
  const placed = placeEveryFile(arch);
  const steps = requestTour(placed, buildFolderGraph(placed));

  it("goes from a screen, through the API and the backend, to the database", () => {
    expect(steps.map((s) => s.role)).toEqual(["Screen", "API", "Backend", "Data", "Database"]);
    expect(steps.map((s) => s.key)).toEqual([
      "frontend/src/routes/items.tsx",
      "backend/app/api/routes/items.py",
      "backend/app/crud.py",
      "backend/app/core/db.py",
      "ext:postgres",
    ]);
  });

  it("starts on the screen whose name matches the API, and chains each step to the last", () => {
    expect(steps[0]!.sentence).toContain("Items page");
    expect(steps.slice(1).every((s, i) => s.from === steps[i]!.key)).toBe(true);
  });

  it("explains every step in a plain sentence", () => {
    for (const step of steps) expect(step.sentence).toMatch(/^[A-Z].{20,}\.$/);
  });

  it("is empty when the code has no API", () => {
    const noApi = { ...arch, nodes: arch.nodes.filter((n) => n.layer !== "api") } as Architecture;
    expect(requestTour(noApi, buildFolderGraph(noApi))).toEqual([]);
  });
});
