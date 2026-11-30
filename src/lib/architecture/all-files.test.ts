import { describe, expect, it } from "vitest";

import { placeEveryFile } from "./all-files";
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

const map = (nodes: ArchitectureNode[], repoFiles: string[]) => ({ version: 1, nodes, edges: [], repoFiles }) as unknown as Architecture;

describe("placeEveryFile", () => {
  const repoFiles = [
    "backend/app/models.py",
    "backend/app/alembic/versions/001_init.py",
    "backend/app/alembic/env.py",
    "backend/tests/test_users.py",
    "frontend/src/components/Button.tsx",
    "frontend/src/components/Button.css",
    "frontend/src/components/Button.test.tsx",
    "frontend/public/logo.svg",
    ".github/workflows/ci.yml",
    "README.md",
    "docs/setup.md",
    "compose.yml",
    "Dockerfile",
    "scripts/seed.sh",
    "package.json",
    "package-lock.json",
    ".vscode/settings.json",
    "data/users.csv",
    "frontend/static/languages/english.json",
    "frontend/storybook/stories/Button.stories.tsx",
    "frontend/src/styles/theme.scss",
  ];
  const before = map(
    [part("models", ["backend/app/models.py", "backend/app/alembic/env.py"]), part("ui", ["frontend/src/components/Button.tsx"])],
    repoFiles,
  );
  const after = placeEveryFile(before);
  const owner = (path: string) => after.nodes.find((n) => n.files.includes(path))?.id;

  it("gives every file in the repository a part", () => {
    for (const path of repoFiles) expect(owner(path), path).toBeDefined();
  });

  it("keeps files next to code with the part that owns their folder", () => {
    expect(owner("backend/app/alembic/versions/001_init.py")).toBe("models");
    expect(owner("frontend/src/components/Button.css")).toBe("ui");
  });

  it("gathers supporting files by kind", () => {
    expect(owner("backend/tests/test_users.py")).toBe("files:tests@backend");
    expect(owner("frontend/src/components/Button.test.tsx")).toBe("files:tests@frontend");
    expect(owner(".github/workflows/ci.yml")).toBe("files:ci");
    expect(owner("README.md")).toBe("files:docs");
    expect(owner("docs/setup.md")).toBe("files:docs");
    expect(owner("compose.yml")).toBe("files:deploy");
    expect(owner("Dockerfile")).toBe("files:deploy");
    expect(owner("scripts/seed.sh")).toBe("files:deploy");
    expect(owner("frontend/public/logo.svg")).toBe("files:assets@frontend");
    expect(owner("data/users.csv")).toBe("files:data");
    expect(owner("frontend/static/languages/english.json")).toBe("files:content@frontend");
    expect(owner("frontend/storybook/stories/Button.stories.tsx")).toBe("files:tests@frontend");
    expect(owner("frontend/src/styles/theme.scss")).toBe("files:styles@frontend");
    expect(owner("package.json")).toBe("files:config");
    expect(owner("package-lock.json")).toBe("files:config");
    expect(owner(".vscode/settings.json")).toBe("files:config");
  });

  it("keeps each box to one app folder, so a file leads to its own folder", () => {
    for (const node of after.nodes.filter((n) => n.support)) {
      const folders = new Set(node.files.map((f) => (f.includes("/") && !f.startsWith(".") ? f.split("/")[0] : "")));
      const own = node.id.includes("@") ? node.id.split("@")[1] : "";
      if (own) expect([...folders]).toEqual([own]);
    }
    expect(after.nodes.filter((n) => n.support).every((n) => n.support && n.fileCount === n.files.length)).toBe(true);
  });

  it("changes nothing when run again, or without a file list", () => {
    expect(placeEveryFile(after)).toBe(after);
    const noList = map([part("a", ["x.ts"])], []);
    expect(placeEveryFile(noList)).toBe(noList);
  });
});
