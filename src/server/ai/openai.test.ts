import { describe, expect, it, vi } from "vitest";

import { OPENAI_KEY_PATTERN, OpenAIKeyError, OpenAIMapModel } from "./openai";

const KEY = "sk-proj-abcdefghijklmnopqrstuvwxyz0123456789";

function reply(status: number, body: unknown) {
  return vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
}

describe("OpenAIMapModel", () => {
  it("sends a strict JSON-schema request with the key and reads the answer", async () => {
    const fetch = reply(200, {
      model: "gpt-6-luna-2026-10-01",
      status: "completed",
      output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: '{"ok":' }, { type: "output_text", text: "true}" }] }],
      usage: { input_tokens: 1200, output_tokens: 300 },
    });
    const model = new OpenAIMapModel({ apiKey: KEY, fetch });
    const result = await model.generate({ system: "sys", messages: [{ role: "user", content: "hi" }], effort: "medium", maxTokens: 9, jsonSchema: { type: "object" } });

    expect(result).toEqual({ text: '{"ok":true}', model: "gpt-6-luna-2026-10-01", usage: { inputTokens: 1200, outputTokens: 300 }, finishReason: "complete" });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(init.headers.Authorization).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({
      model: "gpt-6-luna",
      store: false,
      instructions: "sys",
      max_output_tokens: 9,
      reasoning: { effort: "medium" },
      text: { format: { type: "json_schema", strict: true, schema: { type: "object" } } },
    });
  });

  it("reports a cut-off answer", async () => {
    const model = new OpenAIMapModel({ apiKey: KEY, fetch: reply(200, { status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [] }) });
    expect((await model.generate({ messages: [] })).finishReason).toBe("max_tokens");
  });

  it("explains key and billing problems without repeating the key", async () => {
    const bad = new OpenAIMapModel({ apiKey: KEY, fetch: reply(401, { error: { message: `Incorrect API key provided: ${KEY}`, code: "invalid_api_key" } }) });
    const error = await bad.generate({ messages: [] }).catch((e) => e);
    expect(error).toBeInstanceOf(OpenAIKeyError);
    expect(error.message).toMatch(/didn't accept that key/);
    expect(error.message).not.toContain("sk-");

    const broke = new OpenAIMapModel({ apiKey: KEY, fetch: reply(429, { error: { code: "insufficient_quota", type: "insufficient_quota" } }) });
    await expect(broke.generate({ messages: [] })).rejects.toThrow(/no credit left/);
  });

  it("accepts real key shapes only", () => {
    expect(OPENAI_KEY_PATTERN.test(KEY)).toBe(true);
    expect(OPENAI_KEY_PATTERN.test("sk-svcacct-AAAAAAAAAAAAAAAAAAAAAAAA_bb-cc")).toBe(true);
    expect(OPENAI_KEY_PATTERN.test("hello")).toBe(false);
    expect(OPENAI_KEY_PATTERN.test("sk-short")).toBe(false);
  });
});
