import "server-only";

import { OwnKeyError } from "./key-error";
import type { GenerateRequest, GenerateResult } from "./provider";

/**
 * Claude through the Messages API, for detailed maps: with a person's own key
 * (used for one request, never stored or logged) or the site's key.
 */

export const CLAUDE_MAP_MODELS = {
  /** Fast and cheap, about a cent for a typical map. */
  fast: "claude-haiku-5-5",
  /** Most accurate, around 15-20 cents for a typical map. */
  accurate: "claude-sonnet-5-5",
} as const;
export type ClaudeChoice = keyof typeof CLAUDE_MAP_MODELS;

const MESSAGES_URL = "https://api.anthropic.com/v1/messages";

/** Anthropic API keys: sk-ant-api03-... */
export const CLAUDE_KEY_PATTERN = /^sk-ant-[A-Za-z0-9_-]{20,300}$/;

type MessagesReply = {
  model?: string;
  stop_reason?: string | null;
  content?: { type: string; text?: string }[];
  usage?: { input_tokens?: number; output_tokens?: number };
};

export class ClaudeMapModel {
  readonly id = "claude";

  constructor(private readonly options: { apiKey: string; model?: string; url?: string; fetch?: typeof fetch }) {}

  async generate(request: GenerateRequest): Promise<GenerateResult> {
    const model = this.options.model || CLAUDE_MAP_MODELS.fast;
    // Haiku answers without an effort setting; the larger models take one.
    const effort = request.effort && !/haiku/.test(model) ? { effort: request.effort } : {};
    const format = request.jsonSchema ? { format: { type: "json_schema", schema: request.jsonSchema } } : {};
    const body = {
      model,
      max_tokens: request.maxTokens ?? 16_000,
      ...(request.system ? { system: request.system } : {}),
      messages: request.messages.map((m) => ({ role: m.role, content: m.content })),
      ...(Object.keys({ ...effort, ...format }).length ? { output_config: { ...effort, ...format } } : {}),
    };

    let response: Response;
    try {
      response = await (this.options.fetch ?? fetch)(this.options.url ?? MESSAGES_URL, {
        method: "POST",
        headers: { "x-api-key": this.options.apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: request.signal,
      });
    } catch (error) {
      if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        throw new OwnKeyError("Claude took too long to answer. Try again.");
      }
      throw new OwnKeyError("Could not reach Claude. Try again in a minute.");
    }
    if (!response.ok) throw new OwnKeyError(await describeFailure(response));

    const reply = (await response.json()) as MessagesReply;
    const text = (reply.content ?? [])
      .filter((block) => block.type === "text")
      .map((block) => block.text ?? "")
      .join("");
    const stop = reply.stop_reason;
    return {
      text,
      model: reply.model ?? model,
      usage: { inputTokens: reply.usage?.input_tokens ?? 0, outputTokens: reply.usage?.output_tokens ?? 0 },
      finishReason:
        stop === "end_turn" || stop === "stop_sequence" ? "complete" : stop === "max_tokens" ? "max_tokens" : stop === "refusal" ? "refused" : "other",
    };
  }
}

/** Plain words for Anthropic's errors; their raw messages are never passed through. */
async function describeFailure(response: Response): Promise<string> {
  let detail = "";
  try {
    const body = (await response.json()) as { error?: { type?: string; message?: string } };
    detail = `${body.error?.type ?? ""} ${body.error?.message ?? ""}`;
  } catch {
    // The status alone is enough.
  }
  if (response.status === 401) return "Claude didn't accept that key. Check that you copied the whole key, and that it hasn't been deleted.";
  if (/credit balance|billing|purchase credits/i.test(detail)) {
    return "Your Claude account has no credit left. Add credit under Billing in the Claude Console, then try again.";
  }
  if (response.status === 403) return "This key isn't allowed to use Claude for this. Check the key's workspace in the Claude Console.";
  if (response.status === 404) return "This key's account can't use the Claude model ArchGit needs.";
  if (response.status === 429) return "Claude says this key is sending too many requests. Wait a minute and try again.";
  if (response.status === 529 || response.status >= 500) return "Claude is busy right now. Try again in a few minutes.";
  return "Claude couldn't make this map. Try again.";
}
