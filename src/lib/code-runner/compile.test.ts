import { describe, expect, it } from "vitest";

import { compileWorkspace, localImports, resolveImport } from "./compile";
import { runTargetFor } from "./languages";

describe("runTargetFor", () => {
  it("runs JavaScript, TypeScript and Python in the browser", () => {
    expect(runTargetFor("a.js")).toMatchObject({ where: "browser", engine: "javascript" });
    expect(runTargetFor("src/a.TS")).toMatchObject({ where: "browser", engine: "javascript" });
    expect(runTargetFor("a.py")).toMatchObject({ where: "browser", engine: "python" });
  });
  it("sends compiled languages to the server", () => {
    expect(runTargetFor("main.cpp")).toMatchObject({ where: "server", language: "c++" });
    expect(runTargetFor("Main.java")).toMatchObject({ where: "server", language: "java" });
    expect(runTargetFor("main.rs")).toMatchObject({ where: "server", language: "rust" });
  });
  it("has nothing to run for other files", () => {
    expect(runTargetFor("README.md")).toBeNull();
    expect(runTargetFor("src.py/Makefile")).toBeNull();
  });
});

describe("compileWorkspace", () => {
  it("strips types and converts imports", () => {
    const { modules, errors } = compileWorkspace({ "a.ts": 'import { b } from "./b"; const x: number = b; console.log(x);', "README.md": "# hi" });
    expect(errors).toEqual([]);
    expect(modules["a.ts"]).toContain("require(");
    expect(modules["a.ts"]).not.toContain(": number");
    expect(modules["README.md"]).toBeUndefined();
  });
  it("reports syntax errors with a position", () => {
    expect(compileWorkspace({ "a.ts": "const = 1;" }).errors[0]).toMatch(/^a\.ts:1:7 /);
  });
});

describe("imports", () => {
  const known = new Set(["src/a.ts", "src/lib/b.js", "src/c/index.ts"]);
  it("finds siblings, parents and index files", () => {
    expect(resolveImport("src/lib/b.js", "../a", known)).toBe("src/a.ts");
    expect(resolveImport("src/a.ts", "./lib/b.js", known)).toBe("src/lib/b.js");
    expect(resolveImport("src/a.ts", "./c", known)).toBe("src/c/index.ts");
  });
  it("leaves packages and missing files unresolved", () => {
    expect(resolveImport("src/a.ts", "react", known)).toBeNull();
    expect(resolveImport("src/a.ts", "./nope", known)).toBeNull();
  });
  it("lists what a compiled module imports from the project", () => {
    const code = 'const a = require("./lib/b"); const r = require("react"); require("./missing");';
    expect(localImports("src/a.ts", code, known)).toEqual(["src/lib/b.js"]);
  });
});
