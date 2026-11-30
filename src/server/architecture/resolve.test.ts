import { describe, expect, it } from "vitest";

import { createResolver } from "./resolve";

describe("createResolver", () => {
  const resolve = createResolver({
    paths: [
      "web/src/app/page.tsx",
      "web/src/lib/db.ts",
      "web/src/components/ui/button/index.tsx",
      "web/src/utils.ts",
      "shop/models.py",
      "shop/views.py",
      "shop/__init__.py",
      "core/auth.py",
      "go.mod",
      "internal/db/db.go",
      "internal/db/db_test.go",
      "src/main/java/com/shop/service/UserService.java",
    ],
    tsconfigs: new Map([["web/tsconfig.json", `{ // comment\n "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["./src/*"] }, }, }`]]),
    goMods: new Map([["go.mod", "module example.com/shop\n\ngo 1.22"]]),
  });

  it("resolves relative imports, extensions, index files and tsconfig aliases", () => {
    expect(resolve("web/src/app/page.tsx", "../lib/db")).toEqual({ kind: "internal", paths: ["web/src/lib/db.ts"] });
    expect(resolve("web/src/app/page.tsx", "@/components/ui/button")).toEqual({
      kind: "internal",
      paths: ["web/src/components/ui/button/index.tsx"],
    });
    expect(resolve("web/src/app/page.tsx", "../utils.js")).toEqual({ kind: "internal", paths: ["web/src/utils.ts"] });
  });

  it("names external packages and ignores builtins", () => {
    expect(resolve("web/src/app/page.tsx", "@supabase/ssr/dist")).toEqual({ kind: "external", name: "@supabase/ssr" });
    expect(resolve("web/src/app/page.tsx", "stripe")).toEqual({ kind: "external", name: "stripe" });
    expect(resolve("web/src/app/page.tsx", "node:fs")).toEqual({ kind: "none" });
    expect(resolve("web/src/app/page.tsx", "path")).toEqual({ kind: "none" });
  });

  it("resolves Python, Go and Java modules", () => {
    expect(resolve("shop/views.py", ".models")).toEqual({ kind: "internal", paths: ["shop/models.py"] });
    expect(resolve("shop/views.py", "core.auth")).toEqual({ kind: "internal", paths: ["core/auth.py"] });
    expect(resolve("shop/views.py", "django.db")).toEqual({ kind: "external", name: "django" });
    expect(resolve("shop/views.py", "json")).toEqual({ kind: "none" });
    expect(resolve("main.go", "example.com/shop/internal/db")).toEqual({ kind: "internal", paths: ["internal/db/db.go"] });
    expect(resolve("main.go", "fmt")).toEqual({ kind: "none" });
    expect(resolve("A.java", "com.shop.service.UserService")).toEqual({
      kind: "internal",
      paths: ["src/main/java/com/shop/service/UserService.java"],
    });
  });
});

describe("workspace packages", () => {
  const resolve = createResolver({
    paths: ["packages/util/src/index.ts", "packages/util/src/json.ts", "frontend/src/app.ts"],
    tsconfigs: new Map(),
    goMods: new Map(),
    packageJsons: new Map([["packages/util/package.json", JSON.stringify({ name: "@acme/util", main: "./dist/index.js" })]]),
  });

  it("resolves the repository's own packages to their files", () => {
    expect(resolve("frontend/src/app.ts", "@acme/util")).toEqual({ kind: "internal", paths: ["packages/util/src/index.ts"] });
    expect(resolve("frontend/src/app.ts", "@acme/util/json")).toEqual({ kind: "internal", paths: ["packages/util/src/json.ts"] });
    expect(resolve("frontend/src/app.ts", "react")).toEqual({ kind: "external", name: "react" });
  });
});
