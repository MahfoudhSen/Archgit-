import { describe, expect, it } from "vitest";

import { type FileSignal, folderLanes, type Lane, laneFromPath } from "./lanes";

/**
 * Folders taken from three real repositories, each with the lane a person
 * reading the code would put it in. Signals stand for what the app's parts
 * say about the files, as the analysis would report them.
 */
function lanesFor(files: Record<string, FileSignal | null>, links: [string, string][] = []) {
  const byDir = new Map<string, string[]>();
  const signals = new Map<string, FileSignal>();
  for (const [file, signal] of Object.entries(files)) {
    const dir = file.includes("/") ? file.slice(0, file.lastIndexOf("/")) : "";
    byDir.set(dir, [...(byDir.get(dir) ?? []), file]);
    if (signal) signals.set(file, signal);
  }
  const imports = new Map<string, string[]>();
  const usedBy = new Map<string, string[]>();
  for (const [a, b] of links) {
    imports.set(a, [...(imports.get(a) ?? []), b]);
    usedBy.set(b, [...(usedBy.get(b) ?? []), a]);
  }
  return folderLanes(byDir, signals, imports, usedBy);
}

const expectLanes = (lanes: Map<string, Lane>, expected: Record<string, Lane>) => {
  for (const [dir, lane] of Object.entries(expected)) expect([dir, lanes.get(dir)]).toEqual([dir, lane]);
};

describe("lanes: React + FastAPI (full-stack-fastapi-template)", () => {
  const lanes = lanesFor({
    "README.md": { kind: "docs" },
    ".github/workflows/test-backend.yml": { kind: "ci" },
    "hooks/post_gen_project.py": { part: "frontend" },
    "img/dashboard.png": { kind: "assets" },
    "scripts/test.sh": { kind: "deploy" },
    "frontend/src/routes/login.tsx": { part: "frontend" },
    "frontend/src/components/ui/button.tsx": { part: "frontend" },
    // The generated API client was put in a backend-side part; it still lives in frontend/.
    "frontend/src/client/sdk.gen.ts": { part: "backend" },
    "frontend/public/assets/images/logo.svg": { kind: "assets" },
    "frontend/tests/login.spec.ts": { kind: "tests" },
    "backend/app/api/routes/items.py": { part: "api" },
    "backend/app/api/deps.py": { part: "api" },
    "backend/app/core/db.py": { part: "backend" },
    "backend/app/alembic/versions/e2412789c190_init.py": { part: "backend" },
    "backend/tests/api/routes/test_items.py": { kind: "tests" },
    "packages/react-email/emails/new_account.tsx": { part: "frontend" },
    "packages/react-email/package.json": { kind: "config" },
  });
  it("puts every folder in its lane", () =>
    expectLanes(lanes, {
      "": "docs",
      ".github/workflows": "docs",
      hooks: "docs",
      img: "docs",
      scripts: "docs",
      "frontend/src/routes": "frontend",
      "frontend/src/client": "frontend",
      "frontend/public/assets/images": "frontend",
      "frontend/tests": "frontend",
      "backend/app/api/routes": "api",
      "backend/app/api": "api",
      "backend/app/core": "backend",
      "backend/app/alembic/versions": "backend",
      "backend/tests/api/routes": "backend",
      "packages/react-email": "frontend",
      "packages/react-email/emails": "frontend",
    }));
});

describe("lanes: Next.js (taxonomy)", () => {
  const lanes = lanesFor(
    {
      "app/(marketing)/page.tsx": { part: "frontend" },
      "app/(docs)/docs/page.tsx": null,
      "app/api/posts/route.ts": { part: "backend" },
      "pages/api/auth/[...nextauth].ts": { part: "backend" },
      "components/ui/button.tsx": { part: "frontend" },
      "hooks/use-mounted.ts": null,
      "lib/db.ts": { part: "backend" },
      "prisma/schema.prisma": { part: "backend" },
      "public/og.jpg": { kind: "assets" },
      "styles/globals.css": { kind: "styles" },
      "content/blog/post.mdx": { kind: "content" },
      "types/index.d.ts": { kind: "config" },
      ".husky/pre-commit": { kind: "ci" },
    },
    [
      ["app/(docs)/docs/page.tsx", "components/ui/button.tsx"],
      ["components/ui/button.tsx", "types/index.d.ts"],
      ["app/(marketing)/page.tsx", "hooks/use-mounted.ts"],
    ],
  );
  it("puts every folder in its lane", () =>
    expectLanes(lanes, {
      "app/(marketing)": "frontend",
      "app/(docs)/docs": "frontend",
      "app/api/posts": "api",
      "pages/api/auth": "api",
      "components/ui": "frontend",
      hooks: "frontend",
      lib: "backend",
      prisma: "backend",
      public: "frontend",
      styles: "frontend",
      "content/blog": "frontend",
      types: "frontend",
      ".husky": "docs",
    }));
});

describe("lanes: monorepo (monkeytype)", () => {
  const lanes = lanesFor({
    "frontend/src/ts/controllers/theme-controller.ts": { part: "api" },
    "frontend/src/ts/ape/config.ts": { part: "backend" },
    "frontend/static/languages/english.json": { kind: "content" },
    "frontend/vite-plugins/fonts.ts": { kind: "config" },
    "backend/src/api/routes/users.ts": { part: "api" },
    "backend/src/api/controllers/user.ts": { part: "api" },
    "backend/src/dal/user.ts": { part: "backend" },
    "backend/__tests__/api/controllers/user.spec.ts": { kind: "tests" },
    "packages/contracts/src/users.ts": { part: "backend" },
    "packages/contracts/__test__/users.spec.ts": { kind: "tests" },
    "packages/contracts/package.json": { kind: "config" },
    "packages/oxlint-config/rules/no-x.js": { part: "backend" },
    "packages/tsup-config/src/index.ts": { part: "backend" },
    "docker/frontend/Dockerfile": { kind: "deploy" },
    "docs/CONTRIBUTING.md": { kind: "docs" },
  });
  it("puts every folder in its lane", () =>
    expectLanes(lanes, {
      "frontend/src/ts/controllers": "frontend",
      "frontend/src/ts/ape": "frontend",
      "frontend/static/languages": "frontend",
      "frontend/vite-plugins": "frontend",
      "backend/src/api/routes": "api",
      "backend/src/api/controllers": "api",
      "backend/src/dal": "backend",
      "backend/__tests__/api/controllers": "backend",
      "packages/contracts/src": "backend",
      "packages/contracts/__test__": "backend",
      "packages/contracts": "backend",
      "packages/oxlint-config/rules": "docs",
      "packages/tsup-config/src": "docs",
      "docker/frontend": "docs",
      docs: "docs",
    }));
});

describe("laneFromPath", () => {
  it("reads the folder names the authors chose", () => {
    expect(laneFromPath("web/src/pages")).toBe("frontend");
    expect(laneFromPath("apps/web/components")).toBe("frontend");
    expect(laneFromPath("apps/api/src/users")).toBe("api");
    expect(laneFromPath("server/routes")).toBe("api");
    expect(laneFromPath("server/db")).toBe("backend");
    expect(laneFromPath("src/app/api/users")).toBe("api");
    expect(laneFromPath("src/components")).toBeNull();
  });
});
