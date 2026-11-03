import { describe, expect, it } from "vitest";
import { analyze } from "./analyze";
import { TOKEN_TYPES } from "./types";

const flow = (code: string, name = "f") => {
  const found = analyze("a.ts", code).flows.find((f) => f.name === name);
  if (!found) throw new Error(`no flow named ${name}`);
  return found;
};
const labels = (f: ReturnType<typeof flow>, from: string) =>
  f.edges.filter((e) => f.blocks.find((b) => b.id === e.from)!.lines[0].startsWith(from)).map((e) => e.label);

describe("AST", () => {
  it("records node kinds, offsets and identifier names", () => {
    const code = "const answer = 42;";
    const { ast, nodeCount } = analyze("a.ts", code);
    expect(ast.kind).toBe("SourceFile");
    expect(nodeCount).toBeGreaterThan(4);
    const declaration = ast.children[0].children[0].children[0];
    expect(declaration.kind).toBe("VariableDeclaration");
    expect(code.slice(declaration.start, declaration.end)).toBe("answer = 42");
    expect(declaration.children[0].label).toBe("answer");
  });

  it("uses real kind names, not TypeScript's enum aliases", () => {
    const { ast } = analyze("a.ts", "const a = 1;");
    expect(ast.children[0].kind).toBe("VariableStatement");
    expect(ast.children[0].children[0].children[0].children[1].kind).toBe("NumericLiteral");
  });

  it("keeps keys stable when only the text inside a node changes", () => {
    const a = analyze("a.ts", "const x = 1;").ast;
    const b = analyze("a.ts", "const longer = 100;").ast;
    expect(a.children[0].key).toBe(b.children[0].key);
  });

  it("parses JSX in tsx files", () => {
    const { ast, problems } = analyze("a.tsx", "const a = <div className='x'>hi</div>;");
    expect(problems).toEqual([]);
    expect(JSON.stringify(ast)).toContain("JsxElement");
  });

  it("reports syntax errors with a line and keeps a usable tree", () => {
    const { problems, ast } = analyze("a.ts", "const a = 1;\nfunction ( {");
    expect(problems.length).toBeGreaterThan(0);
    expect(problems[0].line).toBe(2);
    expect(ast.children.length).toBeGreaterThan(0);
  });
});

describe("control flow", () => {
  it("merges straight-line code into one block", () => {
    const f = flow("function f() { a(); b(); c(); }");
    expect(f.blocks.filter((b) => b.kind === "block")).toHaveLength(1);
    expect(f.complexity).toBe(1);
  });

  it("branches an if with true and false edges", () => {
    const f = flow("function f(x) { if (x) { a(); } b(); }");
    expect(labels(f, "if (x)").sort()).toEqual(["false", "true"]);
    expect(f.complexity).toBe(2);
  });

  it("sends return to exit and marks what follows as unreachable", () => {
    const f = flow("function f() { return 1; dead(); }");
    const dead = f.blocks.find((b) => b.lines[0].startsWith("dead"))!;
    expect(dead.kind).toBe("unreachable");
    expect(f.edges.some((e) => e.label === "return" && e.to === f.blocks.find((b) => b.kind === "exit")!.id)).toBe(true);
    expect(f.complexity).toBe(1);
  });

  it("draws a back edge for while and exits it on false", () => {
    const f = flow("function f(x) { while (x) { a(); } b(); }");
    expect(f.edges.filter((e) => e.back)).toHaveLength(1);
    expect(labels(f, "while (x)").sort()).toEqual(["false", "true"]);
    expect(f.complexity).toBe(2);
  });

  it("has no false edge on while (true)", () => {
    const f = flow("function f() { while (true) { if (a()) break; } b(); }");
    expect(labels(f, "while (true)")).toEqual(["true"]);
    expect(f.edges.some((e) => e.label === "break")).toBe(true);
  });

  it("routes break and continue in for-of", () => {
    const f = flow("function f(xs) { for (const x of xs) { if (x) continue; if (y) break; a(); } b(); }");
    const head = f.blocks.find((b) => b.lines[0].startsWith("for"))!;
    expect(head.kind).toBe("loop");
    const toHead = f.edges.filter((e) => e.to === head.id && e.back);
    expect(toHead.some((e) => e.label === "continue")).toBe(true);
    expect(f.edges.find((e) => e.label === "break")!.to).toBe(f.blocks.find((b) => b.lines[0].startsWith("b()"))!.id);
  });

  it("handles labeled break out of nested loops", () => {
    const f = flow("function f() { outer: for (;;) { for (;;) { break outer; } } after(); }");
    expect(f.edges.find((e) => e.label === "break")!.to).toBe(f.blocks.find((b) => b.lines[0].startsWith("after"))!.id);
  });

  it("runs do-while bodies before the condition", () => {
    const f = flow("function f() { do { a(); } while (c()); }");
    const cond = f.blocks.find((b) => b.lines[0].startsWith("while"))!;
    expect(f.edges.find((e) => e.back)!.from).toBe(cond.id);
    expect(f.complexity).toBe(2);
  });

  it("models switch cases, fallthrough and a missing default", () => {
    const f = flow("function f(x) { switch (x) { case 1: a(); case 2: b(); break; case 3: c(); break; } d(); }");
    expect(labels(f, "switch").sort()).toEqual(["case 1", "case 2", "case 3", "no match"]);
    const a = f.blocks.find((b) => b.lines[0].startsWith("a()"))!;
    const b = f.blocks.find((b) => b.lines[0].startsWith("b()"))!;
    expect(f.edges.some((e) => e.from === a.id && e.to === b.id)).toBe(true);
    expect(f.complexity).toBe(4);
  });

  it("sends throws in try to catch", () => {
    const f = flow("function f() { try { throw e; } catch (err) { h(); } z(); }");
    const c = f.blocks.find((b) => b.lines[0].startsWith("catch"))!;
    expect(f.edges.find((e) => e.label === "throw")!.to).toBe(c.id);
    expect(labels(f, "try")).toContain("throws");
  });

  it("sends a return in try through finally before leaving", () => {
    const f = flow("function f() { try { return 1; } finally { clean(); } }");
    const fin = f.blocks.find((b) => b.lines[0] === "finally")!;
    const exit = f.blocks.find((b) => b.kind === "exit")!;
    expect(f.edges.find((e) => e.label === "return")!.to).toBe(fin.id);
    expect(f.edges.some((e) => e.from === fin.id && e.to === exit.id)).toBe(true);
  });

  it("throws outside try go straight to exit", () => {
    const f = flow("function f() { throw e; }");
    expect(f.edges.find((e) => e.label === "throw")!.to).toBe(f.blocks.find((b) => b.kind === "exit")!.id);
  });

  it("finds arrows, methods and callbacks", () => {
    const names = analyze("a.ts", "const g = (x) => x + 1; class A { m() { [].map(() => 1); } }").flows.map((f) => f.name);
    expect(names).toContain("g");
    expect(names).toContain("m");
    expect(names.some((n) => n.includes("callback"))).toBe(true);
  });

  it("does not count nested function branches in the parent", () => {
    const f = flow("function f() { const g = () => { if (a) b(); }; g(); }");
    expect(f.complexity).toBe(1);
  });
});

describe("semantic tokens", () => {
  const decode = (code: string) => {
    const { tokens } = analyze("a.tsx", code);
    const lines = code.split("\n");
    const out: Record<string, string> = {};
    let line = 0;
    let char = 0;
    for (let i = 0; i < tokens.length; i += 5) {
      line += tokens[i];
      char = tokens[i] ? tokens[i + 1] : char + tokens[i + 1];
      out[`${lines[line].slice(char, char + tokens[i + 2])}@${line}:${char}`] = TOKEN_TYPES[tokens[i + 3]];
    }
    return out;
  };

  it("classifies by meaning, including inside closures", () => {
    const out = decode("function run(limit: Size) {\n  const go = () => limit;\n  return go();\n}");
    expect(out["run@0:9"]).toBe("function");
    expect(out["limit@0:13"]).toBe("parameter");
    expect(out["Size@0:20"]).toBe("type");
    expect(out["limit@1:19"]).toBe("parameter");
    expect(out["go@2:9"]).toBe("function");
  });

  it("emits tokens in document order for Monaco's delta encoding", () => {
    const { tokens } = analyze("a.ts", "const a = 1;\nconst b = a;\nb.c();");
    for (let i = 0; i < tokens.length; i += 5) {
      expect(tokens[i]).toBeGreaterThanOrEqual(0);
      if (tokens[i] === 0 && i > 0) expect(tokens[i + 1]).toBeGreaterThan(0);
    }
  });
});
