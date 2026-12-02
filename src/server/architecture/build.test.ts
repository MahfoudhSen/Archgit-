import { describe, expect, it } from "vitest";

import { buildArchitecture, staticSummary } from "./build";
import { classifyFile } from "./classify";

const fw = (...names: string[]) => names.map((name) => ({ name, category: "fullstack" as const, evidence: "" }));

function build(files: Record<string, string>, frameworks = fw("Next.js", "React", "Supabase")) {
  return buildArchitecture({
    files: Object.keys(files).map((path) => ({ path })),
    contents: new Map(Object.entries(files)),
    frameworks,
    commitSha: "abc123",
    snapshotId: "s1",
    now: new Date("2026-10-02T00:00:00Z"),
  });
}

const edge = (a: ReturnType<typeof build>, source: string, target: string) =>
  a.edges.find((e) => e.source === source && e.target === target)?.relationship;

describe("classifyFile", () => {
  const next = { frameworks: new Set(["Next.js"]) };
  it.each([
    ["src/app/(auth)/login/page.tsx", "page:login", "page"],
    ["src/app/dashboard/settings/page.tsx", "page:dashboard", "page"],
    ["src/app/layout.tsx", "page:shell", "page"],
    ["src/app/api/users/[id]/route.ts", "api:users", "api"],
    ["src/app/(app)/projects/actions.ts", "api:projects", "api"],
    ["src/components/ui/button.tsx", "component:ui", "component"],
    ["src/components/checkout/cart.tsx", "component:checkout", "component"],
    ["src/hooks/useCart.ts", "state:hooks", "state"],
    ["src/lib/auth.ts", "auth:core", "auth"],
    ["src/lib/supabase/client.ts", "data:client", "model"],
    ["supabase/migrations/001_init.sql", "data:schema", "model"],
    ["src/server/github/client.ts", "service:github", "service"],
    ["src/middleware.ts", "service:middleware", "service"],
  ])("%s -> %s", (path, key, type) => {
    expect(classifyFile(path, next)).toMatchObject({ key, type });
  });

  it.each([
    ["server/routes/users.js", "api:users"],
    ["server/controllers/orderController.js", "api:order"],
    ["server/services/emailService.js", "service:email"],
    ["server/models/User.js", "data:models"],
    ["shop/views.py", "api:shop"],
    ["shop/models.py", "data:models"],
    ["src/main/java/com/shop/controller/UserController.java", "api:user"],
    ["src/main/java/com/shop/repository/UserRepository.java", "data:access"],
    ["src/main/java/com/shop/service/UserService.java", "service:user"],
  ])("%s -> %s", (path, key) => {
    expect(classifyFile(path, { frameworks: new Set() })).toMatchObject({ key });
  });

  it.each(["src/app/page.test.tsx", "tests/test_views.py", "next.config.ts", "README.md", "public/logo.svg", "src/types.d.ts"])(
    "skips %s",
    (path) => {
      expect(classifyFile(path, next)).toBeNull();
    },
  );
});

describe("buildArchitecture", () => {
  it("maps a Next.js + Supabase app into layers with typed relationships", () => {
    const a = build({
      "tsconfig.json": '{"compilerOptions":{"paths":{"@/*":["./src/*"]}}}',
      "src/app/(auth)/login/page.tsx": 'import { LoginForm } from "@/components/auth/login-form";',
      "src/components/auth/login-form.tsx": 'import { signIn } from "@/app/(auth)/actions";\nimport { Button } from "@/components/ui/button";',
      "src/components/ui/button.tsx": 'import { cn } from "@/lib/utils";',
      "src/lib/utils.ts": "export const cn = () => ''",
      "src/app/(auth)/actions.ts": 'import { createClient } from "@/lib/supabase/server";\nimport { requireUser } from "@/lib/auth";',
      "src/lib/auth.ts": 'import { createClient } from "@/lib/supabase/server";',
      "src/lib/supabase/server.ts": 'import { createServerClient } from "@supabase/ssr";',
      "src/app/dashboard/page.tsx": 'export default async function Page() { await fetch("/api/projects"); }',
      "src/app/api/projects/route.ts": 'import Stripe from "stripe";\nimport { createClient } from "@/lib/supabase/server";',
      "supabase/migrations/001_init.sql": "create table projects ();",
    });

    const ids = a.nodes.map((n) => n.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "page:login",
        "page:dashboard",
        "component:auth",
        "component:ui",
        "api:auth",
        "api:projects",
        "auth:core",
        "data:client",
        "data:schema",
        "ext-supabase",
        "ext-stripe",
      ]),
    );
    expect(a.layers.map((l) => l.id)).toEqual(["frontend", "api", "backend", "data", "external"]);
    expect(edge(a, "page:login", "component:auth")).toBe("renders");
    expect(edge(a, "component:auth", "api:auth")).toBe("calls");
    expect(edge(a, "api:auth", "auth:core")).toBe("authenticates");
    expect(edge(a, "page:dashboard", "api:projects")).toBe("calls"); // from fetch("/api/projects")
    expect(edge(a, "data:client", "ext-supabase")).toBe("queries");
    expect(edge(a, "api:projects", "ext-stripe")).toBe("integrates");
    expect(edge(a, "data:schema", "ext-supabase")).toBe("defines");
    expect(edge(a, "component:ui", "utility:shared-library")).toBe("imports");
    expect(a.nodes.find((n) => n.id === "page:login")).toMatchObject({ name: "Login page", layer: "frontend" });
    expect(a.stats.filesMapped).toBe(10);
    expect(staticSummary(a, "Next.js + Supabase")).toMatch(/^A Next\.js \+ Supabase application with 2 page groups.*Supabase/);
  });

  it("maps an Express + Prisma backend and names its database from the schema", () => {
    const a = build(
      {
        "server/index.js": "const users = require('./routes/users');",
        "server/routes/users.js": "const svc = require('../services/userService');",
        "server/services/userService.js": "const { PrismaClient } = require('@prisma/client');",
        "prisma/schema.prisma": 'datasource db {\n  provider = "postgresql"\n  url = env("DATABASE_URL")\n}',
      },
      fw("Express", "Prisma"),
    );
    expect(edge(a, "service:entry", "api:users")).toBe("calls");
    expect(edge(a, "api:users", "service:user")).toBe("uses");
    expect(edge(a, "service:user", "ext-postgres")).toBe("queries");
    expect(edge(a, "data:schema", "ext-postgres")).toBe("defines");
  });

  it("maps a Django app", () => {
    const a = build(
      {
        "shop/views.py": "from .models import Product\nfrom .services import pricing",
        "shop/models.py": "from django.db import models",
        "shop/services.py": "import stripe",
        "requirements.txt": "django",
      },
      fw("Django"),
    );
    expect(edge(a, "api:shop", "data:models")).toBe("uses");
    expect(edge(a, "api:shop", "service:shop")).toBe("uses");
    expect(edge(a, "service:shop", "ext-stripe")).toBe("integrates");
  });

  it("folds crowded types into an Other node", () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 15; i++) files[`src/app/section${i}/page.tsx`] = "";
    const a = build(files);
    const pages = a.nodes.filter((n) => n.type === "page");
    expect(pages).toHaveLength(12);
    expect(pages.find((n) => n.id === "page:other")).toMatchObject({ name: "Other pages", fileCount: 4 });
  });

  it("labels arrows with the names used and lists what each part offers", () => {
    const a = build({
      "src/app/login/page.tsx": 'import { signIn, getUser } from "../../lib/auth";\nexport default function Login() {}',
      "src/lib/auth.ts": "/** Signs people in with Supabase and reads their session. */\nexport async function signIn() {}\nexport function getUser() {}\nexport function unused() {}",
      "src/app/api/orders/route.ts": "export async function GET() {}\nexport async function POST() {}",
    });
    const edge = a.edges.find((e) => e.target === "auth:core")!;
    expect(edge.symbols).toEqual(["getUser", "signIn"]);
    const auth = a.nodes.find((n) => n.id === "auth:core")!;
    expect(auth.description).toMatch(/^Signs people in with Supabase/);
    expect(auth.highlights?.slice(0, 2)).toEqual(["getUser", "signIn"]);
    expect(auth.highlights).toContain("unused");
    expect(a.nodes.find((n) => n.type === "api")!.highlights).toEqual(["GET /api/orders", "POST /api/orders"]);
  });

  it("maps a curated list from its README", () => {
    const readme = "# Awesome\n## Contents\n- [Audio](#audio)\n## Audio\n- [Foo](https://x)\n- [Bar](https://y)\n## Video\n### Players\n- [Baz](https://z)\n";
    const a = build({ "README.md": readme, ".github/workflows/check.yml": "name: Check links\non: push" });
    expect(a.nodes.map((n) => n.name)).toEqual(["README", "Audio", "Video", "GitHub Actions"]);
    expect(a.nodes.find((n) => n.name === "Audio")).toMatchObject({ detail: "2 entries" });
    expect(a.edges.find((e) => e.target === "docs:section:audio")).toMatchObject({ label: "lists 2" });
    expect(a.edges.find((e) => e.source === "docs:workflows")).toBeUndefined();
  });

  it("splits a one-folder library into its modules and leaves tests and docs off", () => {
    const files: Record<string, string> = {
      "fastlib/__init__.py": "from .routing import Router",
      "fastlib/routing.py": "from .params import Param\nclass Router: ...",
      "fastlib/params.py": "class Param: ...",
      "fastlib/encoders.py": "def encode(): ...",
      "fastlib/security/__init__.py": "",
      "fastlib/security/oauth2.py": "from ..params import Param",
      "tests/test_routing.py": "from fastlib.routing import Router",
      "docs_src/tutorial/app.py": "from fastlib import Router",
    };
    const a = build(files, fw());
    const names = a.nodes.map((n) => n.name);
    expect(names).toEqual(expect.arrayContaining(["Routing", "Params", "Encoders", "Auth service"]));
    expect(a.nodes.flatMap((n) => n.files).some((f) => f.startsWith("tests/") || f.startsWith("docs_src/"))).toBe(false);
    expect(a.edges.some((e) => e.source.endsWith("/routing") && e.target.endsWith("/params"))).toBe(true);
  });

  it("is deterministic", () => {
    const files = { "src/app/page.tsx": 'import x from "../lib/x"', "src/lib/x.ts": "" };
    expect(build(files)).toEqual(build(files));
  });
});

describe("data connections and separate projects", () => {
  const python = () => fw("Streamlit");

  it("connects scripts that share saved files, and names the files", () => {
    const a = build(
      {
        "requirements.txt": "streamlit",
        "app.py": "import streamlit as st\nmodel = joblib.load('models/best.pkl')",
        "src/train_model.py": "joblib.dump(m, '../models/best.pkl')",
      },
      python(),
    );
    expect(a.nodes.map((n) => [n.id, n.type]).sort()).toEqual([["page:app", "page"], ["script:train-model", "service"]]);
    expect(a.edges).toEqual([
      expect.objectContaining({ source: "script:train-model", target: "page:app", relationship: "shares-data", dataFiles: ["models/best.pkl"] }),
    ]);
  });

  it("names Streamlit pages from their files", () => {
    const a = build({ "requirements.txt": "", "pages/1_🌐_Community_Insights.py": "import streamlit as st" }, python());
    expect(a.nodes[0]).toMatchObject({ name: "Community insights page", type: "page" });
  });

  it("makes no arrow when the shared file can't be read from the code", () => {
    const a = build({ "requirements.txt": "", "a.py": "joblib.dump(m, f'{x}.pkl')", "b.py": "joblib.load(f'{x}.pkl')" }, python());
    expect(a.edges).toEqual([]);
  });

  it("keeps separate projects apart, without their folder names leaking in", () => {
    const a = build({
      "Desktop/parking/requirements.txt": "",
      "Desktop/parking/Home.py": "import streamlit",
      "walkata/package.json": "{}",
      "walkata/app/page.tsx": "export default function P() {}",
    });
    expect([...new Set(a.nodes.map((n) => n.project))].sort()).toEqual(["parking", "walkata"]);
    expect(a.nodes.map((n) => n.id).sort()).toEqual(["parking/page:home", "walkata/page:home"]);
    expect(a.nodes.some((n) => n.name.includes("Desktop"))).toBe(false);
    expect(staticSummary(a, null)).toContain("2 separate projects");
  });

  it("keeps one project when the root has a manifest", () => {
    const a = build({ "package.json": "{}", "apps/web/package.json": "{}", "apps/web/app/page.tsx": "", "apps/site/package.json": "{}", "apps/site/app/page.tsx": "" });
    expect(a.nodes.every((n) => n.project === undefined)).toBe(true);
  });

  it("treats frontend and backend folders as one app", () => {
    const a = build({ "frontend/package.json": "{}", "frontend/app/page.tsx": "", "backend/requirements.txt": "", "backend/services/users.py": "" });
    expect(a.nodes.every((n) => n.project === undefined)).toBe(true);
  });

  it("merges projects that import each other", () => {
    const a = build({
      "one/package.json": "{}",
      "one/app/page.tsx": 'import x from "../../two/lib/x";',
      "two/package.json": "{}",
      "two/lib/x.ts": "export default 1",
    });
    expect(a.nodes.every((n) => n.project === undefined)).toBe(true);
  });
});

describe("separate apps in one repository", () => {
  it("calls screens in a routes/ folder pages, not endpoints", () => {
    expect(classifyFile("frontend/src/routes/_layout/admin.tsx", { frameworks: new Set(["React"]) })).toMatchObject({ type: "page", layer: "frontend" });
    expect(classifyFile("backend/app/api/routes/users.py", { frameworks: new Set() })).toMatchObject({ type: "api" });
  });

  it("keeps each app's code apart when a part spans both", () => {
    const files: Record<string, string> = {};
    for (const name of ["a", "b", "c", "d"]) {
      files[`frontend/src/components/${name}.tsx`] = "export const x = 1;";
      files[`backend/app/services/${name}.py`] = "x = 1";
    }
    files["frontend/src/lib/auth.ts"] = "export function login() {}";
    files["backend/app/auth/security.py"] = "def verify(): pass";
    const map = build(files, fw("React", "FastAPI"));
    const auth = map.nodes.filter((n) => n.type === "auth");
    expect(auth).toHaveLength(2);
    expect(auth.map((n) => n.files[0]!.split("/")[0]).sort()).toEqual(["backend", "frontend"]);
  });
});

describe("file list for the tree beside the map", () => {
  it("keeps every listed file, sorted, not just the analyzed ones", () => {
    const map = buildArchitecture({
      files: [{ path: "src/app/page.tsx" }],
      contents: new Map([["src/app/page.tsx", "export default function Page() {}"]]),
      frameworks: fw("Next.js"),
      commitSha: "abc",
      snapshotId: null,
      allPaths: ["src/app/page.tsx", "README.md", "public/logo.png"],
    });
    expect(map.repoFiles).toEqual(["README.md", "public/logo.png", "src/app/page.tsx"]);
  });
});

describe("fileLinks", () => {
  it("records which repository file imports which, including tests", () => {
    const a = build({
      "src/lib/math.ts": "export const add = (a: number, b: number) => a + b;",
      "src/app/page.tsx": 'import { add } from "../lib/math";\nexport default function Page() { return add(1, 2); }',
      "src/lib/math.test.ts": 'import { add } from "./math";\nimport { it } from "vitest";',
    });
    const links = (a.fileLinks ?? []).map(([from, to]) => `${a.repoFiles![from]} -> ${a.repoFiles![to]}`);
    expect(links).toContain("src/app/page.tsx -> src/lib/math.ts");
    expect(links).toContain("src/lib/math.test.ts -> src/lib/math.ts");
    expect(links).not.toContainEqual(expect.stringContaining("vitest"));
  });
});

describe("fileLinks for Python", () => {
  it("links 'from package import module' to the module's own file", () => {
    const a = build(
      {
        "backend/app/api/main.py": "from app.api.routes import items, users\n",
        "backend/app/api/routes/__init__.py": "",
        "backend/app/api/routes/items.py": "from app.models import Item\n",
        "backend/app/api/routes/users.py": "x = 1\n",
        "backend/app/models.py": "class Item: pass\n",
      },
      fw("FastAPI"),
    );
    const links = (a.fileLinks ?? []).map(([from, to]) => `${a.repoFiles![from]} -> ${a.repoFiles![to]}`);
    expect(links).toContain("backend/app/api/main.py -> backend/app/api/routes/items.py");
    expect(links).toContain("backend/app/api/main.py -> backend/app/api/routes/users.py");
    expect(links).toContain("backend/app/api/routes/items.py -> backend/app/models.py");
  });
});

describe("system facts", () => {
  it("finds a Python app's database from its dependency list", () => {
    const a = build(
      {
        "backend/pyproject.toml": '[project]\ndependencies = [\n  "fastapi>=0.1",\n  "psycopg[binary]>=3.3,<4",\n  "sqlmodel>=0.0.4",\n]\n',
        "backend/app/models.py": "from sqlmodel import Field, SQLModel\nclass User(SQLModel, table=True):\n    id: int = Field(primary_key=True)\n",
      },
      fw("FastAPI"),
    );
    const database = a.nodes.find((n) => n.type === "database");
    expect(database?.name).toBe("PostgreSQL");
    expect(a.edges.some((e) => e.target === database!.id)).toBe(true);
  });

  it("connects a web app's /api/v1/... calls to the API file of the same name", () => {
    const a = build(
      {
        "frontend/src/client/sdk.ts": "export const list = () => request({ url: '/api/v1/items/' });\n",
        "frontend/src/routes/items.tsx": 'import { list } from "../client/sdk";\nexport default function Items() { return list(); }\n',
        "backend/app/api/routes/items.py": 'from fastapi import APIRouter\nrouter = APIRouter(prefix="/items")\n@router.get("/")\ndef read_items(): ...\n',
      },
      fw("FastAPI"),
    );
    const api = a.nodes.find((n) => n.files.includes("backend/app/api/routes/items.py"))!;
    const client = a.nodes.find((n) => n.files.includes("frontend/src/client/sdk.ts"))!;
    expect(a.edges.some((e) => e.source === client.id && e.target === api.id)).toBe(true);
  });
});
