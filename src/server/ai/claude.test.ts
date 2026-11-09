import { describe, expect, it, vi } from "vitest";

import { ClaudeMapModel } from "./claude";
import { OwnKeyError } from "./key-error";

const KEY = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789";
const reply = (status: number, body: unknown) =>
  vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

describe("ClaudeMapModel", () => {
  it("sends a structured request with the key and reads the answer", async () => {
    const fetch = reply(200, {
      model: "claude-haiku-5-5",
      stop_reason: "end_turn",
      content: [{ type: "text", text: '{"ok":true}' }],
      usage: { input_tokens: 40_000, output_tokens: 6_000 },
    });
    const result = await new ClaudeMapModel({ apiKey: KEY, fetch }).generate({
      system: "sys",
      messages: [{ role: "user", content: "hi" }],
      effort: "medium",
      jsonSchema: { type: "object" },
    });
    expect(result).toEqual({ text: '{"ok":true}', model: "claude-haiku-5-5", usage: { inputTokens: 40_000, outputTokens: 6_000 }, finishReason: "complete" });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(init.headers["x-api-key"]).toBe(KEY);
    const body = JSON.parse(init.body);
    // Haiku gets no effort setting; the schema still constrains the answer.
    expect(body.output_config).toEqual({ format: { type: "json_schema", schema: { type: "object" } } });
    expect(body.system).toBe("sys");
  });

  it("gives Sonnet an effort setting", async () => {
    const fetch = reply(200, { stop_reason: "end_turn", content: [], usage: {} });
    await new ClaudeMapModel({ apiKey: KEY, model: "claude-sonnet-5-5", fetch }).generate({ messages: [], effort: "medium" });
    expect(JSON.parse(fetch.mock.calls[0]![1].body).output_config).toEqual({ effort: "medium" });
  });

  it("explains key and billing problems in plain words", async () => {
    const bad = new ClaudeMapModel({ apiKey: KEY, fetch: reply(401, { error: { type: "authentication_error", message: "invalid x-api-key" } }) });
    const error = await bad.generate({ messages: [] }).catch((e) => e);
    expect(error).toBeInstanceOf(OwnKeyError);
    expect(error.message).toMatch(/didn't accept that key/);
    const broke = new ClaudeMapModel({
      apiKey: KEY,
      fetch: reply(400, { error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } }),
    });
    await expect(broke.generate({ messages: [] })).rejects.toThrow(/no credit left/);
  });
});
