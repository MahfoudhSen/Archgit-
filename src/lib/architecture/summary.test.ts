import { describe, expect, it } from "vitest";

import type { FolderBox } from "./folders";
import { folderSummary } from "./summary";
import type { ArchitectureNode } from "./types";

const box = (dir: string, files: string[] = [`${dir}/a.ts`]): FolderBox => ({ id: `dir:${dir}`, dir, files, sectionId: "lane:frontend" });

describe("folderSummary", () => {
  it("explains common folders in one plain sentence", () => {
    expect(folderSummary(box("frontend/src/components"), "frontend", new Map())).toMatch(/pieces of the screen/);
    expect(folderSummary(box("backend/app/alembic/versions"), "backend", new Map())).toMatch(/database's structure/);
    expect(folderSummary(box(".github/workflows"), "docs", new Map())).toMatch(/every push/);
  });

  it("reads the same name differently by lane", () => {
    expect(folderSummary(box("frontend/src/routes"), "frontend", new Map())).toMatch(/screens/);
    expect(folderSummary(box("backend/app/api/routes"), "api", new Map())).toMatch(/endpoints/);
  });

  it("explains Next.js address folders", () => {
    expect(folderSummary(box("app/posts/[postId]"), "frontend", new Map())).toMatch(/changing part/);
    expect(folderSummary(box("app/(marketing)"), "frontend", new Map())).toMatch(/marketing pages/);
  });

  it("falls back to the part the files belong to, then the lane", () => {
    const part = { name: "Payments", description: "Charges cards through Stripe.", support: false } as ArchitectureNode;
    expect(folderSummary(box("backend/billing", ["backend/billing/charge.py"]), "backend", new Map([["backend/billing/charge.py", part]]))).toBe(
      "Part of Payments: charges cards through Stripe.",
    );
    expect(folderSummary(box("backend/zzz"), "backend", new Map())).toMatch(/^Backend code/);
  });

  it("every summary is one sentence", () => {
    for (const dir of ["", "src/lib", "styles", "public", "locales", "prisma", "workers"]) {
      expect(folderSummary(box(dir), "frontend", new Map())).toMatch(/^[A-Z][^]*\.$/);
    }
  });
});
