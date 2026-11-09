import { describe, expect, it, vi } from "vitest";

import { buildDirectRequest, callDirect, DirectAIError, parseDirectReply, providerForKey } from "./direct";

const CLAUDE = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789";
const OPENAI = "sk-proj-abcdefghijklmnopqrstuvwxyz0123456789";
const reply = (status: number, body: unknown) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
const request = { system: "sys", messages: [{ role: "user" as const, content: "hi" }], maxTokens: 100, effort: "medium" as const, jsonSchema: { type: "object" } };

describe("direct AI calls from the browser", () => {
  it("tells Claude and OpenAI keys apart", () => {
    expect(providerForKey(CLAUDE)).toBe("claude");
    expect(providerForKey(` ${OPENAI} `)).toBe("openai");
    expect(providerForKey("hello")).toBeNull();
  });

  it("sends Claude the browser opt-in header and the key only to Anthropic", () => {
    const { url, headers, body } = buildDirectRequest("claude", CLAUDE, "claude-haiku-5-5", request);
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect(headers).toMatchObject({ "x-api-key": CLAUDE, "anthropic-dangerous-direct-browser-access": "true" });
    // Haiku takes no effort setting; the schema still applies.
    expect(body.output_config).toEqual({ format: { type: "json_schema", schema: { type: "object" } } });
    expect(buildDirectRequest("claude", CLAUDE, "claude-sonnet-5-5", request).body.output_config).toMatchObject({ effort: "medium" });
  });

  it("builds a strict OpenAI request that isn't stored", () => {
    const { url, headers, body } = buildDirectRequest("openai", OPENAI, "gpt-6-luna", request);
    expect(url).toBe("https://api.openai.com/v1/responses");
    expect(headers.Authorization).toBe(`Bearer ${OPENAI}`);
    expect(body).toMatchObject({ store: false, instructions: "sys", text: { format: { strict: true } } });
  });

  it("reads both providers' answers", () => {
    expect(
      parseDirectReply("claude", "m", { stop_reason: "end_turn", content: [{ type: "text", text: "hi" }], usage: { input_tokens: 5, output_tokens: 2 } }),
    ).toEqual({ text: "hi", model: "m", usage: { inputTokens: 5, outputTokens: 2 }, finishReason: "complete" });
    expect(parseDirectReply("openai", "m", { status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [] }).finishReason).toBe("max_tokens");
  });

  it("calls the provider and explains failures without repeating the key", async () => {
    const ok = reply(200, { model: "claude-haiku-5-5", stop_reason: "end_turn", content: [{ type: "text", text: "yes" }], usage: {} });
    expect((await callDirect(CLAUDE, "fast", request, { fetch: ok })).text).toBe("yes");
    expect(JSON.parse(ok.mock.calls[0]![1].body).model).toBe("claude-haiku-5-5");

    const bad = reply(401, { error: { message: `invalid x-api-key ${CLAUDE}` } });
    const error = await callDirect(CLAUDE, "fast", request, { fetch: bad }).catch((e) => e);
    expect(error).toBeInstanceOf(DirectAIError);
    expect(error.message).toMatch(/didn't accept that key/);
    expect(error.message).not.toContain("sk-");

    const broke = reply(400, { error: { message: "Your credit balance is too low" } });
    await expect(callDirect(CLAUDE, "accurate", request, { fetch: broke })).rejects.toThrow(/no credit left/);
    await expect(callDirect("nope", "fast", request, { fetch: ok })).rejects.toThrow(/doesn't look like/);
  });
});
