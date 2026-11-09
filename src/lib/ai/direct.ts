/**
 * Calls Claude or OpenAI straight from the visitor's browser with their own
 * key, so the key never reaches ArchGit's server. ArchGit's server prepares
 * the prompt (without the key) and checks the answer afterwards.
 *
 * Works anywhere fetch does, so it is tested in Node and used in the browser.
 */

export type DirectProvider = "claude" | "openai";
export type ClaudeChoice = "fast" | "accurate";

export const CLAUDE_MODELS: Record<ClaudeChoice, string> = { fast: "claude-haiku-5-5", accurate: "claude-sonnet-5-5" };
export const OPENAI_MODEL = "gpt-6-luna";

const CLAUDE_KEY = /^sk-ant-[A-Za-z0-9_-]{20,300}$/;
const OPENAI_KEY = /^sk-[A-Za-z0-9_-]{20,300}$/;

export type DirectRequest = {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  maxTokens: number;
  effort?: "low" | "medium" | "high";
  jsonSchema?: Record<string, unknown>;
};

export type DirectResult = {
  text: string;
  model: string;
  usage: { inputTokens: number; outputTokens: number };
  finishReason: "complete" | "max_tokens" | "refused" | "other";
};

/** A problem the visitor can fix, already in plain words. Never contains the key. */
export class DirectAIError extends Error {}

export function providerForKey(rawKey: string): DirectProvider | null {
  const key = rawKey.trim();
  if (CLAUDE_KEY.test(key)) return "claude";
  if (OPENAI_KEY.test(key)) return "openai";
  return null;
}

export function modelFor(provider: DirectProvider, choice: ClaudeChoice): string {
  return provider === "claude" ? CLAUDE_MODELS[choice] : OPENAI_MODEL;
}

/** The HTTP request for one call. Exported so tests can check exactly what is sent. */
export function buildDirectRequest(
  provider: DirectProvider,
  key: string,
  model: string,
  request: DirectRequest,
): { url: string; headers: Record<string, string>; body: Record<string, unknown> } {
  if (provider === "claude") {
    // Haiku answers without an effort setting; the larger models take one.
    const effort = request.effort && !/haiku/.test(model) ? { effort: request.effort } : {};
    const format = request.jsonSchema ? { format: { type: "json_schema", schema: request.jsonSchema } } : {};
    const outputConfig = { ...effort, ...format };
    return {
      url: "https://api.anthropic.com/v1/messages",
      headers: {
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        // Anthropic's opt-in for calls made from a web page with the visitor's own key.
        "anthropic-dangerous-direct-browser-access": "true",
        "content-type": "application/json",
      },
      body: {
        model,
        max_tokens: request.maxTokens,
        system: request.system,
        messages: request.messages,
        ...(Object.keys(outputConfig).length ? { output_config: outputConfig } : {}),
      },
    };
  }
  return {
    url: "https://api.openai.com/v1/responses",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: {
      model,
      store: false,
      instructions: request.system,
      input: request.messages,
      max_output_tokens: request.maxTokens,
      ...(request.effort ? { reasoning: { effort: request.effort } } : {}),
      ...(request.jsonSchema
        ? { text: { format: { type: "json_schema", name: "archgit", strict: true, schema: request.jsonSchema } } }
        : {}),
    },
  };
}

type ClaudeReply = { model?: string; stop_reason?: string | null; content?: { type: string; text?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } };
type OpenAIReply = {
  model?: string;
  status?: string;
  incomplete_details?: { reason?: string | null } | null;
  output?: { type: string; content?: { type: string; text?: string }[] }[];
  usage?: { input_tokens?: number; output_tokens?: number };
};

export function parseDirectReply(provider: DirectProvider, model: string, json: unknown): DirectResult {
  if (provider === "claude") {
    const reply = json as ClaudeReply;
    const stop = reply.stop_reason;
    return {
      text: (reply.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join(""),
      model: reply.model ?? model,
      usage: { inputTokens: reply.usage?.input_tokens ?? 0, outputTokens: reply.usage?.output_tokens ?? 0 },
      finishReason: stop === "end_turn" || stop === "stop_sequence" ? "complete" : stop === "max_tokens" ? "max_tokens" : stop === "refusal" ? "refused" : "other",
    };
  }
  const reply = json as OpenAIReply;
  const parts = (reply.output ?? []).filter((item) => item.type === "message").flatMap((item) => item.content ?? []);
  return {
    text: parts.filter((p) => p.type === "output_text").map((p) => p.text ?? "").join(""),
    model: reply.model ?? model,
    usage: { inputTokens: reply.usage?.input_tokens ?? 0, outputTokens: reply.usage?.output_tokens ?? 0 },
    finishReason: parts.some((p) => p.type === "refusal")
      ? "refused"
      : reply.status === "completed"
        ? "complete"
        : reply.incomplete_details?.reason === "max_output_tokens"
          ? "max_tokens"
          : "other",
  };
}

/** Plain words for provider errors. Their own messages can repeat part of the key, so they're never shown. */
export function describeDirectFailure(provider: DirectProvider, status: number, json: unknown): string {
  const name = provider === "claude" ? "Claude" : "OpenAI";
  const detail = JSON.stringify((json as { error?: unknown })?.error ?? "");
  if (status === 401) return `${name} didn't accept that key. Check that you copied the whole key, and that it hasn't been deleted.`;
  if (/credit balance|insufficient_quota|billing|purchase credits/i.test(detail)) {
    return provider === "claude"
      ? "Your Claude account has no credit left. Add credit under Billing in the Claude Console, then try again."
      : "Your OpenAI account has no credit left. Add credit under Billing on the OpenAI platform, then try again.";
  }
  if (status === 403 || status === 404) return `This key's ${name} account can't use the model ArchGit needs. Check the key's permissions.`;
  if (status === 429) return `${name} says this key is sending too many requests. Wait a minute and try again.`;
  if (status >= 500) return `${name} is busy right now. Try again in a few minutes.`;
  return `${name} couldn't answer that. Try again.`;
}

/** One call from the browser to the provider, with the visitor's key. */
export async function callDirect(
  key: string,
  choice: ClaudeChoice,
  request: DirectRequest,
  options: { fetch?: typeof fetch; signal?: AbortSignal } = {},
): Promise<DirectResult> {
  const provider = providerForKey(key);
  if (!provider) throw new DirectAIError("That doesn't look like a Claude key (sk-ant-...) or an OpenAI key (sk-...).");
  const model = modelFor(provider, choice);
  const { url, headers, body } = buildDirectRequest(provider, key.trim(), model, request);
  let response: Response;
  try {
    response = await (options.fetch ?? fetch)(url, { method: "POST", headers, body: JSON.stringify(body), signal: options.signal });
  } catch (error) {
    if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) {
      throw new DirectAIError("The AI took too long to answer. Try again.");
    }
    throw new DirectAIError(`Couldn't reach ${provider === "claude" ? "Claude" : "OpenAI"} from this browser. Check your connection, or turn off an ad blocker for this site.`);
  }
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new DirectAIError(describeDirectFailure(provider, response.status, json));
  return parseDirectReply(provider, model, json);
}
