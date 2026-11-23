import { describe, expect, it } from "vitest";

import { gridLayout, layoutDiagram, routePath } from "./layout";
import { buildOverview, codeRoot, sectionsFor, shortLabel } from "./overview";
import type { Architecture, ArchitectureEdge, ArchitectureNode } from "./types";

function part(id: string, layer: ArchitectureNode["layer"], files: string[], type: ArchitectureNode["type"] = "service"): ArchitectureNode {
  return { id, name: id, type, layer, description: "", files, fileCount: files.length, concepts: [] };
}
function link(source: string, target: string, relationship: ArchitectureEdge["relationship"] = "calls"): ArchitectureEdge {
  return { id: `${source}-${target}`, source, target, relationship, weight: 1 };
}
function map(nodes: ArchitectureNode[], edges: ArchitectureEdge[]): Architecture {
  return { version: 1, nodes, edges } as unknown as Architecture;
}

/** A frontend app and a backend app in one repository, like full-stack-fastapi-template. */
const fullStack = map(
  [
    part("login", "frontend", ["frontend/src/routes/login.tsx"], "page"),
    part("admin", "frontend", ["frontend/src/routes/admin.tsx"], "page"),
    part("client", "frontend", ["frontend/src/client/sdk.ts"], "utility"),
    part("users-api", "api", ["backend/app/api/routes/users.py"], "api"),
    part("items-api", "api", ["backend/app/api/routes/items.py"], "api"),
    part("crud", "backend", ["backend/app/crud.py"]),
    part("models", "data", ["backend/app/models.py"], "model"),
    part("postgres", "external", [], "database"),
  ],
  [
    link("login", "client", "uses"),
    link("admin", "client", "uses"),
    link("client", "users-api"),
    link("client", "items-api"),
    link("users-api", "crud"),
    link("items-api", "crud"),
    link("crud", "models", "imports"),
    link("models", "postgres", "queries"),
  ],
);

describe("sections", () => {
  it("finds where each part's code lives", () => {
    expect(codeRoot(part("x", "backend", ["backend/app/a.py", "backend/app/b.py"]))).toBe("backend");
    expect(codeRoot(part("x", "backend", ["packages/funbox/src/a.ts"]))).toBe("packages/funbox");
    expect(codeRoot(part("x", "external", []))).toBeNull();
  });

  it("makes one section per app, screens first, with outside services left out", () => {
    const sections = sectionsFor(fullStack);
    expect(sections.map((s) => [s.title, s.folder])).toEqual([
      ["Frontend", "frontend/"],
      ["Backend", "backend/"],
    ]);
    expect(sections.flatMap((s) => s.nodeIds)).not.toContain("postgres");
    expect(new Set(sections.map((s) => s.tone)).size).toBe(2);
  });

  it("uses the app's layers as sections when there's only one app", () => {
    const single = map(
      [part("home", "frontend", ["app/page.tsx"], "page"), part("api", "api", ["app/api/route.ts"], "api"), part("db", "data", ["lib/db.ts"], "model")],
      [link("home", "api"), link("api", "db")],
    );
    expect(sectionsFor(single).map((s) => s.title)).toEqual(["Screens & UI", "API", "Data"]);
  });
});

describe("buildOverview", () => {
  it("folds smaller parts of a big section into one box, and opens it on request", () => {
    const many = map(
      Array.from({ length: 14 }, (_, i) => part(`s${i}`, "backend", [`backend/s${i}.py`])).concat(part("ui", "frontend", ["web/a.ts", "web/b.ts"])),
      Array.from({ length: 14 }, (_, i) => link("ui", `s${i}`)).concat(Array.from({ length: 5 }, (_, i) => link(`s${i}`, `s${i + 5}`))),
    );
    const overview = buildOverview(many);
    const more = overview.nodes.find((n) => n.kind === "more");
    expect(more).toBeDefined();
    expect(overview.nodes.filter((n) => n.kind === "part").length).toBeLessThan(15);
    // Arrows into folded parts merge into one arrow to the "+N more" box.
    const intoMore = overview.edges.filter((e) => e.source === "ui" && e.target === more!.id);
    expect(intoMore).toHaveLength(1);
    expect(intoMore[0]!.count).toBeGreaterThan(1);

    const opened = buildOverview(many, { openSections: new Set([more!.sectionId]) });
    expect(opened.nodes.some((n) => n.kind === "more")).toBe(false);
    expect(opened.nodes).toHaveLength(15);
  });

  it("shows one section with the parts it connects to when focused", () => {
    const focused = buildOverview(fullStack, { focusSection: "root:frontend" });
    const ids = focused.nodes.map((n) => n.id).sort();
    expect(ids).toEqual(["admin", "client", "items-api", "login", "users-api"]);
  });

  it("labels arrows with short verbs and marks helper imports dashed", () => {
    const overview = buildOverview(fullStack);
    const imports = overview.edges.find((e) => e.id === "crud->models")!;
    expect(imports.dashed).toBe(true);
    expect(overview.edges.find((e) => e.id === "client->users-api")!.dashed).toBe(false);
    expect(overview.edges.find((e) => e.id === "client->users-api")!.primary).toBe(true);
    expect(shortLabel("calls GET /api/v1/users/me/password")).toBe("calls GET…");
    expect(shortLabel("renders")).toBe("renders");
  });
});

describe("layoutDiagram", () => {
  it("flows top to bottom, keeps sections apart and routes every arrow", () => {
    const overview = buildOverview(fullStack);
    const layout = layoutDiagram(overview, { labels: true });
    const y = (id: string) => layout.boxes.get(id)!.y;
    expect(y("login")).toBeLessThan(y("client"));
    expect(y("client")).toBeLessThan(y("users-api"));
    // A helper import doesn't shape the layout, but still gets a route for when it's shown.
    expect(overview.edges.find((e) => e.id === "crud->models")!.primary).toBe(false);
    expect(y("models")).toBeLessThan(y("postgres"));
    const front = layout.sections.get("root:frontend")!;
    const back = layout.sections.get("root:backend")!;
    const overlap = !(front.y + front.height <= back.y || back.y + back.height <= front.y || front.x + front.width <= back.x || back.x + back.width <= front.x);
    expect(overlap).toBe(false);
    for (const edge of overview.edges) expect(layout.edges.get(edge.id)?.points.length).toBeGreaterThanOrEqual(2);
    // No two boxes overlap.
    const boxes = [...layout.boxes.values()];
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!, b = boxes[j]!;
        expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
      }
  });

  it("draws rounded bends", () => {
    expect(routePath([{ x: 0, y: 0 }, { x: 0, y: 50 }, { x: 50, y: 50 }])).toMatch(/^M0,0 L0,36 Q0,50 14,50 L50,50$/);
  });
});

describe("leftover parts", () => {
  it("join the app they connect to instead of forming a stray section", () => {
    const withStray = map([...fullStack.nodes, part("script", "backend", ["main.py"])], [...fullStack.edges, link("script", "crud")]);
    const sections = sectionsFor(withStray);
    expect(sections.map((s) => s.title)).toEqual(["Frontend", "Backend"]);
    expect(sections[1]!.nodeIds).toContain("script");
  });
});

describe("detailed maps", () => {
  it("use the AI's named subsystems as sections", () => {
    const grouped = map(
      [
        { ...part("ui", "frontend", ["web/a.tsx"], "page"), group: "Typing test" },
        { ...part("res", "frontend", ["web/r.tsx"], "page"), group: "Results" },
        { ...part("api", "api", ["srv/api.ts"], "api"), group: "Results" },
      ],
      [link("ui", "api"), link("res", "api")],
    );
    expect(sectionsFor(grouped).map((s) => s.title).sort()).toEqual(["Results", "Typing test"]);
  });
});

describe("gridLayout", () => {
  it("places every box without overlaps as a fallback", () => {
    const layout = gridLayout(buildOverview(fullStack));
    const boxes = [...layout.boxes.values()];
    expect(boxes).toHaveLength(buildOverview(fullStack).nodes.length);
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!, b = boxes[j]!;
        expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
      }
  });
});
