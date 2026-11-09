import { describe, expect, it, vi } from "vitest";

import type { Architecture } from "@/lib/architecture/types";
import { answerMapQuestion, describeMap, pickFiles } from "./map-chat";

const architecture: Architecture = {
  version: 1,
  generatedAt: "2026-11-08T00:00:00Z",
  commitSha: "abc",
  snapshotId: null,
  source: "static",
  nodes: [
    { id: "auth", name: "Auth service", type: "auth", layer: "backend", description: "Signs people in.", files: ["src/lib/auth.ts", ".env.local"], fileCount: 2, concepts: [], highlights: ["signIn"] },
    { id: "db", name: "Database client", type: "model", layer: "data", description: "Talks to Postgres.", files: ["src/lib/db/client.ts", "src/lib/db/orders.ts"], fileCount: 2, concepts: [] },
  ],
  edges: [{ id: "auth->db", source: "auth", target: "db", relationship: "queries", weight: 1, symbols: ["getUser"] }],
  layers: [],
  stats: { filesMapped: 4, filesParsed: 4, importsResolved: 1 },
};

describe("map chat", () => {
  it("picks files that match the question and never secret files", () => {
    expect(pickFiles(architecture, "How do orders get saved to the database?")).toEqual(["src/lib/db/orders.ts", "src/lib/db/client.ts"]);
    expect(pickFiles(architecture, "how does sign in work with auth")).toEqual(["src/lib/auth.ts"]);
  });

  it("describes the map with parts, files and named connections", () => {
    const text = describeMap(architecture, "A shop.");
    expect(text).toContain("Summary: A shop.");
    expect(text).toContain("- Auth service [auth, backend]: Signs people in. Offers: signIn.");
    expect(text).toContain("- Auth service -> Database client: queries getUser");
  });

  it("answers with the files it read and the cost", async () => {
    const generate = vi.fn().mockResolvedValue({ text: "It saves in `src/lib/db/orders.ts`.", model: "claude-haiku-5-5", usage: { inputTokens: 5_000, outputTokens: 200 }, finishReason: "complete" });
    const readFile = vi.fn(async (path: string) => (path.endsWith("orders.ts") ? 'const API_KEY = "sk-live-abcdefghijklmnopqrstuvwxyz123456";\nexport function saveOrder() {}' : "export const db = 1;"));
    const reply = await answerMapQuestion({
      model: { generate },
      architecture,
      summary: "",
      repo: "a/b",
      question: "How are orders saved in the database?",
      history: [{ role: "assistant", content: "stray" }, { role: "user", content: "hi" }, { role: "assistant", content: "hello" }],
      readFile,
    });
    expect(reply).toMatchObject({ answer: "It saves in `src/lib/db/orders.ts`.", filesRead: ["src/lib/db/orders.ts", "src/lib/db/client.ts"] });
    expect(reply.costUsd).toBeCloseTo(0.0006, 6);
    const request = generate.mock.calls[0]![0];
    expect(request.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(request.system).toContain('<file path="src/lib/db/orders.ts">');
    expect(request.system).not.toContain("sk-live-abcdefghijklmnopqrstuvwxyz123456");
  });
});
