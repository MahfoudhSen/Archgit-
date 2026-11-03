import { describe, expect, it } from "vitest";

import { createRateLimiter, fromPistonResponse, toPistonRequest } from "./piston";

describe("Piston mapping", () => {
  it("sends the file under its own name", () => {
    const body = toPistonRequest({ language: "java", fileName: "Main.java", source: "x", stdin: "1" });
    expect(body.files).toEqual([{ name: "Main.java", content: "x" }]);
    expect(body.stdin).toBe("1");
  });
  it("returns compile errors and skips the run", () => {
    const out = fromPistonResponse({ compile: { code: 1, stderr: "main.c:1: error\n" }, run: { stdout: "no", code: null } });
    expect(out.ok).toBe(false);
    expect(out.lines).toEqual([{ kind: "stderr", text: "main.c:1: error" }]);
  });
  it("returns program output", () => {
    const out = fromPistonResponse({ compile: { code: 0 }, run: { stdout: "a\nb\n", stderr: "w\n", code: 0 } });
    expect(out.ok).toBe(true);
    expect(out.lines.map((line) => line.text)).toEqual(["a", "b", "w"]);
  });
  it("explains a killed program", () => {
    const out = fromPistonResponse({ run: { code: null, signal: "SIGKILL" } });
    expect(out.ok).toBe(false);
    expect(out.lines[0].text).toContain("too long");
  });
});

describe("rate limiter", () => {
  it("blocks past the limit and recovers after the window", () => {
    let time = 0;
    const allow = createRateLimiter(2, 1000, () => time);
    expect([allow("a"), allow("a"), allow("a"), allow("b")]).toEqual([true, true, false, true]);
    time = 1001;
    expect(allow("a")).toBe(true);
  });
});
