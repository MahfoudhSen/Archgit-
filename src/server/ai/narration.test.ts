import { describe, expect, it } from "vitest";

import { parseNarration } from "./narration";
import type { ArchitectureBrief, GenerateResult } from "./provider";

const brief: ArchitectureBrief = {
  stack: "Next.js",
  languages: ["TypeScript"],
  nodes: [
    { id: "page:login", name: "Login page", type: "page", layer: "frontend", files: [] },
    { id: "auth:core", name: "Auth service", type: "auth", layer: "backend", files: [] },
  ],
  edges: [],
  excerpts: [],
};

const result = (text: string, finishReason: GenerateResult["finishReason"] = "complete"): GenerateResult => ({
  text,
  model: "m",
  usage: { inputTokens: 10, outputTokens: 5 },
  finishReason,
});

describe("parseNarration", () => {
  it("keeps known nodes only, de-duplicates and clips long text", () => {
    const narration = parseNarration(
      brief,
      result(
        JSON.stringify({
          summary: "A shop.",
          nodes: [
            { id: "page:login", name: "Login Page", description: "Lets students sign in.", concepts: ["Forms", "Auth"] },
            { id: "page:login", name: "Dup", description: "Dup", concepts: [] },
            { id: "made-up", name: "Invented", description: "Not in the code.", concepts: [] },
            { id: "auth:core", name: "x".repeat(100), description: "y".repeat(1000), concepts: [] },
          ],
        }),
      ),
    );
    expect(narration?.nodes.map((n) => n.id)).toEqual(["page:login", "auth:core"]);
    expect(narration?.nodes[1]!.name.length).toBeLessThanOrEqual(40);
    expect(narration?.nodes[1]!.description.length).toBeLessThanOrEqual(400);
    expect(narration?.summary).toBe("A shop.");
  });

  it("rejects invalid JSON, wrong shapes and incomplete replies", () => {
    expect(parseNarration(brief, result("not json"))).toBeNull();
    expect(parseNarration(brief, result('{"summary": 1}'))).toBeNull();
    expect(parseNarration(brief, result('{"summary":"s","nodes":[]}', "max_tokens"))).toBeNull();
  });
});
