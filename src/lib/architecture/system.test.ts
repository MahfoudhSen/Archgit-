import { describe, expect, it } from "vitest";

import { placeEveryFile } from "./all-files";
import { buildFolderGraph } from "./folders";
import { buildSystem } from "./system";
import { layoutSystem } from "./system-layout";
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
  "frontend/src/client/sdk.ts",
  "frontend/vite.config.ts",
  "backend/app/api/routes/items.py",
  "backend/app/api/routes/login.py",
  "backend/app/crud.py",
  "backend/app/core/security.py",
  "backend/app/models.py",
  "README.md",
];

const arch = {
  repoFiles: files,
  nodes: [
    part("items-page", { name: "Items page", type: "page", layer: "frontend", files: ["frontend/src/routes/items.tsx"] }),
    part("login-page", { name: "Login page", type: "page", layer: "frontend", files: ["frontend/src/routes/login.tsx"] }),
    part("client", { name: "API client", layer: "backend", files: ["frontend/src/client/sdk.ts"] }),
    part("items-api", { name: "Items API", type: "api", layer: "api", files: ["backend/app/api/routes/items.py"], highlights: ["GET /", "POST /", "read_items"] }),
    part("login-api", { name: "Login API", type: "api", layer: "api", files: ["backend/app/api/routes/login.py"], highlights: ["POST /login/access-token"] }),
    part("crud", { name: "Core services", description: "Creates and updates users and items. More text.", files: ["backend/app/crud.py"] }),
    part("auth", { name: "Auth service", type: "auth", files: ["backend/app/core/security.py"] }),
    part("models", { name: "Data models", type: "model", layer: "data", files: ["backend/app/models.py"], highlights: ["User", "Item", "UserCreate", "ItemPublic"] }),
    part("ext-postgres", { name: "PostgreSQL", type: "database", layer: "data", description: "Relational database that stores the app's data." }),
    part("ext-stripe", { name: "Stripe", type: "external", layer: "external", description: "Payment processing." }),
  ],
  edges: [
    { id: "1", source: "items-page", target: "client", relationship: "uses", weight: 1 },
    { id: "2", source: "client", target: "items-api", relationship: "requests", weight: 3, symbols: ["/api/v1/items"] },
    { id: "3", source: "items-api", target: "crud", relationship: "calls", weight: 2 },
    { id: "4", source: "login-api", target: "auth", relationship: "authenticates", weight: 1 },
    { id: "5", source: "crud", target: "models", relationship: "uses", weight: 2 },
    { id: "6", source: "models", target: "ext-postgres", relationship: "queries", weight: 1 },
    { id: "7", source: "crud", target: "ext-stripe", relationship: "integrates", weight: 1 },
    // Backwards (backend to frontend) connections are never drawn.
    { id: "8", source: "crud", target: "items-page", relationship: "uses", weight: 1 },
  ],
} as unknown as Architecture;

describe("buildSystem", () => {
  const placed = placeEveryFile(arch);
  const system = buildSystem(placed, buildFolderGraph(placed));
  const box = (title: string) => system.boxes.find((b) => b.title === title);

  it("draws the system in five columns, from the person to the data", () => {
    expect(box("Person")?.column).toBe(0);
    expect(box("Web app")?.column).toBe(1);
    expect(box("API server")?.column).toBe(2);
    expect(box("Core services")?.column).toBe(3);
    expect(box("PostgreSQL")?.kind).toBe("database");
    expect(box("Stripe")?.kind).toBe("outside");
    expect(box("Data access")?.column).toBe(4);
  });

  it("puts the API client that lives in frontend/ in the web app, not the backend", () => {
    expect(box("Web app")?.partIds).toContain("client");
  });

  it("shows real screens, routes and stored data, not inputs and outputs", () => {
    expect(box("Web app")?.lines.map((l) => l.text)).toEqual(["2 screens", "Items", "Login"]);
    const api = box("API server")!.lines.map((l) => l.text);
    expect(api).toContain("GET /");
    expect(api).toContain("POST /login/access-token");
    expect(api).not.toContain("read_items");
    expect(box("Data access")?.lines.map((l) => l.text)).toEqual(["models", "User · Item"]);
    expect(box("Web app")?.tech).toBe("React · Vite");
    expect(box("API server")?.tech).toBe("Python");
  });

  it("labels arrows with what happens, from the code's own connections", () => {
    const arrow = (from: string, to: string) => system.arrows.find((a) => a.from === box(from)!.id && a.to === box(to)!.id);
    expect(arrow("Person", "Web app")?.label).toBe("uses");
    expect(arrow("Web app", "API server")).toMatchObject({ label: "sends requests", detail: "/api/v1/items" });
    expect(arrow("API server", "Auth service")?.label).toBe("checks sign-in");
    expect(arrow("Core services", "Stripe")?.label).toBe("takes payments");
    expect(arrow("Data access", "PostgreSQL")?.label).toBe("reads & writes");
    expect(arrow("Core services", "Web app")).toBeUndefined();
  });

  it("explains every box in a sentence", () => {
    for (const b of system.boxes) expect(b.summary).toMatch(/^[A-Z].+\.$/);
    expect(box("Core services")?.summary).toBe("Creates and updates users and items.");
  });

  it("says plainly what a repository doesn't have", () => {
    const library = {
      ...arch,
      repoFiles: ["backend/app/crud.py", "backend/app/core/security.py", "README.md"],
      nodes: arch.nodes.filter((n) => n.id === "crud" || n.id === "auth"),
      edges: [],
    } as unknown as Architecture;
    const placedLibrary = placeEveryFile(library);
    const notes = buildSystem(placedLibrary, buildFolderGraph(placedLibrary)).notes.join(" ");
    expect(notes).toMatch(/No frontend/);
    expect(notes).toMatch(/No database/);
  });
});

describe("layoutSystem", () => {
  const placed = placeEveryFile(arch);
  const system = buildSystem(placed, buildFolderGraph(placed));
  const layout = layoutSystem(system);

  it("never overlaps two boxes", () => {
    const boxes = [...layout.boxes.entries()];
    for (const [id, a] of boxes) {
      for (const [other, b] of boxes) {
        if (id === other) continue;
        const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
        expect(overlap, `${id} / ${other}`).toBe(false);
      }
    }
  });

  it("runs every arrow from its box to the next, left to right or straight down", () => {
    for (const arrow of layout.arrows) {
      const a = layout.boxes.get(arrow.from)!;
      const b = layout.boxes.get(arrow.to)!;
      const start = arrow.points[0]!;
      const end = arrow.points.at(-1)!;
      expect(start.x).toBeGreaterThanOrEqual(a.x);
      expect(end.x).toBeLessThanOrEqual(b.x + b.width);
      expect(b.x >= a.x).toBe(true);
    }
  });

  it("keeps arrow labels apart", () => {
    const labels = layout.arrows.map((a) => a.labelAt);
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const same = Math.abs(labels[i]!.x - labels[j]!.x) < 1 && Math.abs(labels[i]!.y - labels[j]!.y) < 20;
        expect(same).toBe(false);
      }
    }
  });
});
