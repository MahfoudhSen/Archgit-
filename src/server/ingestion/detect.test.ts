import { describe, expect, it } from "vitest";

import {
  detectFrameworks,
  parseManifest,
  primaryLanguage,
  selectManifestPaths,
  stackSummary,
  summarizeLanguages,
} from "./detect";

describe("languages", () => {
  it("summarises by size and picks the main programming language", () => {
    const stats = summarizeLanguages([
      { path: "src/App.tsx", size: 4000 },
      { path: "src/api.ts", size: 2000 },
      { path: "README.md", size: 9000 },
      { path: "server/app.py", size: 1000 },
      { path: "logo.svg", size: 50 },
    ]);
    expect(stats[0]!.language).toBe("Markdown");
    expect(primaryLanguage(stats)).toBe("TypeScript");
    expect(stats.find((s) => s.language === "TypeScript")!.files).toBe(2);
  });
});

describe("manifests", () => {
  it("selects root and shallow manifests only", () => {
    expect(
      selectManifestPaths(["package.json", "frontend/package.json", "a/b/c/package.json", "backend/pom.xml", "src/x.ts"]),
    ).toEqual(["package.json", "backend/pom.xml", "frontend/package.json"]);
  });

  it("parses package.json", () => {
    const deps = parseManifest(
      "package.json",
      JSON.stringify({ dependencies: { next: "16.0.0", "@supabase/supabase-js": "^2" }, devDependencies: { vitest: "^5" } }),
    );
    expect(deps.map((d) => d.name)).toEqual(["next", "@supabase/supabase-js", "vitest"]);
    expect(deps[2]!.dev).toBe(true);
  });

  it("survives invalid JSON", () => {
    expect(parseManifest("package.json", "{nope")).toEqual([]);
  });

  it("parses requirements.txt", () => {
    const deps = parseManifest("requirements.txt", "Django>=5.0\n# comment\nfastapi[all]==0.110\n-r other.txt\npsycopg2-binary\n");
    expect(deps.map((d) => d.name)).toEqual(["django", "fastapi", "psycopg2-binary"]);
  });

  it("parses pom.xml", () => {
    const pom = `<project><parent><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-parent</artifactId></parent>
      <dependencies><dependency>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-starter-web</artifactId>
      </dependency><dependency><groupId>org.postgresql</groupId><artifactId>postgresql</artifactId><version>42.7</version></dependency></dependencies></project>`;
    const names = parseManifest("backend/pom.xml", pom).map((d) => d.name);
    expect(names).toContain("org.springframework.boot:spring-boot-starter-web");
    expect(names).toContain("org.postgresql:postgresql");
  });

  it("parses build.gradle", () => {
    const deps = parseManifest(
      "build.gradle",
      `plugins { id 'org.springframework.boot' version '3.3.0' }\ndependencies {\n implementation 'org.springframework.boot:spring-boot-starter-data-jpa'\n runtimeOnly("org.postgresql:postgresql:42.7.1")\n}`,
    );
    expect(deps.map((d) => d.name)).toContain("org.springframework.boot:spring-boot-starter-data-jpa");
    expect(deps.map((d) => d.name)).toContain("org.postgresql:postgresql");
  });

  it("parses go.mod", () => {
    const deps = parseManifest("go.mod", "module x\n\nrequire (\n\tgithub.com/gin-gonic/gin v1.10.0\n\tgithub.com/jackc/pgx/v5 v5.5.0\n)\n");
    expect(deps.map((d) => d.name)).toEqual(["github.com/gin-gonic/gin", "github.com/jackc/pgx/v5"]);
  });
});

describe("frameworks", () => {
  it("detects a Next.js + Supabase app", () => {
    const deps = parseManifest(
      "package.json",
      JSON.stringify({ dependencies: { next: "16", react: "19", "@supabase/supabase-js": "2" }, devDependencies: { tailwindcss: "4" } }),
    );
    const frameworks = detectFrameworks(["package.json", "next.config.ts"], deps);
    expect(frameworks.map((f) => f.name)).toEqual(["Next.js", "React", "Supabase", "Tailwind CSS"]);
    expect(stackSummary(frameworks)).toBe("Next.js + Supabase");
  });

  it("detects a React + Spring Boot + PostgreSQL split repo", () => {
    const deps = [
      ...parseManifest("frontend/package.json", JSON.stringify({ dependencies: { react: "18", axios: "1" } })),
      ...parseManifest(
        "backend/pom.xml",
        `<dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-web</artifactId></dependency>
         <dependency><groupId>org.postgresql</groupId><artifactId>postgresql</artifactId></dependency>`,
      ),
    ];
    const frameworks = detectFrameworks([], deps);
    expect(stackSummary(frameworks)).toBe("React + Spring Boot + PostgreSQL");
  });

  it("returns nothing for an unknown stack", () => {
    expect(stackSummary(detectFrameworks(["main.c"], []))).toBeNull();
  });
});
