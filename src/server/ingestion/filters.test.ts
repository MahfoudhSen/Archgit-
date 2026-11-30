import { describe, expect, it } from "vitest";

import { createFileFilter, normalizePattern, parseIgnoreRules } from "./filters";

describe("createFileFilter", () => {
  const classify = createFileFilter();

  it.each([
    ".env",
    ".env.local",
    "apps/web/.env.production",
    "config/prod.env",
    "deploy/server.pem",
    "keys/private.key",
    "id_rsa",
    "home/.ssh/id_ed25519",
    ".aws/credentials",
    "credentials.json",
    "gcp-service-account.json",
    "config/secrets.yml",
    ".npmrc",
    "infra/terraform.tfstate",
    "infra/prod.tfvars",
  ])("never ingests secret file %s", (path) => {
    expect(classify(path)).toBe("secret");
  });

  it.each([".env.example", "apps/api/.env.sample"])("keeps example env file %s", (path) => {
    expect(classify(path)).toBe("include");
  });

  it.each([
    "node_modules/react/index.js",
    "web/node_modules/x/y.js",
    ".git/config",
    "dist/main.js",
    "build/index.html",
    ".next/server/app.js",
    "target/classes/App.class",
    "venv/lib/site.py",
    "package-lock.json",
    "public/logo.png",
    "assets/font.woff2",
    "static/app.min.js",
  ])("ignores %s by default", (path) => {
    expect(classify(path)).toBe("ignored");
  });

  it.each([
    "src/app/page.tsx",
    "src/main/java/com/app/UserService.java",
    "backend/app/main.py",
    "package.json",
    "README.md",
    "src/env/index.ts",
    "Dockerfile",
  ])("includes source file %s", (path) => {
    expect(classify(path)).toBe("include");
  });

  it("applies project ignore rules gitignore-style", () => {
    const custom = createFileFilter(["docs", "*.generated.ts", "/scripts/", "legacy/**"]);
    expect(custom("docs/intro.md")).toBe("ignored");
    expect(custom("packages/a/docs/x.md")).toBe("ignored");
    expect(custom("src/api.generated.ts")).toBe("ignored");
    expect(custom("scripts/seed.ts")).toBe("ignored");
    expect(custom("tools/scripts/seed.ts")).toBe("include");
    expect(custom("legacy/old.js")).toBe("ignored");
    expect(custom("src/index.ts")).toBe("include");
  });

  it("does not let project rules re-include secrets", () => {
    const custom = createFileFilter(["!.env"]);
    expect(custom(".env")).toBe("secret");
  });
});

describe("parseIgnoreRules", () => {
  it("keeps valid lines, skips comments, reports negations", () => {
    const result = parseIgnoreRules("# docs\ndocs/\n\n*.log\n!keep.log\ndocs/\n");
    expect(result.patterns).toEqual(["docs/", "*.log"]);
    expect(result.invalid).toEqual(["!keep.log"]);
  });
});

describe("normalizePattern", () => {
  it("expands bare names to any depth", () => {
    expect(normalizePattern("docs")).toEqual(["**/docs", "**/docs/**"]);
    expect(normalizePattern("*.log")).toEqual(["**/*.log"]);
    expect(normalizePattern("/scripts/")).toEqual(["scripts/**"]);
  });
});

describe("listedFiles", () => {
  it("lists every file except secrets and ignored folders", async () => {
    const { listedFiles } = await import("./filters");
    const tree = [
      { path: "src", type: "tree" },
      { path: "src/app.ts", type: "blob" },
      { path: "README.md", type: "blob" },
      { path: ".env", type: "blob" },
      { path: ".env.example", type: "blob" },
      { path: "node_modules/react/index.js", type: "blob" },
      { path: "data/2024/01.csv", type: "blob" },
      { path: "package-lock.json", type: "blob" },
      { path: "dist/app.js", type: "blob" },
      { path: ".vscode/settings.json", type: "blob" },
    ];
    expect(listedFiles(tree)).toEqual([
      "src/app.ts",
      "README.md",
      ".env.example",
      "data/2024/01.csv",
      "package-lock.json",
      "dist/app.js",
      ".vscode/settings.json",
    ]);
  });
});

describe("hiddenSecretCount", () => {
  it("counts the secret files left out of the list, but not examples or dependencies", async () => {
    const { hiddenSecretCount } = await import("./filters");
    const tree = [
      { path: ".env", type: "blob" },
      { path: "backend/.env.local", type: "blob" },
      { path: ".env.example", type: "blob" },
      { path: "node_modules/x/.env", type: "blob" },
      { path: "src/app.ts", type: "blob" },
    ];
    expect(hiddenSecretCount(tree)).toBe(2);
  });
});
