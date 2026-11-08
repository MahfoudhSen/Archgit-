import "server-only";

import type { GenerateRequest, GenerateResult } from "./provider";

/**
 * OpenAI through the Responses API, for people who bring their own key. The
 * key is used for this one request and never stored or logged by ArchGit.
 */

export const DEFAULT_OPENAI_MODEL = "gpt-6-luna";
const OPENAI_URL = "https://api.openai.com/v1/responses";

/** OpenAI secret keys: sk-..., sk-proj-..., sk-svcacct-... */
export const OPENAI_KEY_PATTERN = /^sk-[A-Za-z0-9_-]{20,300}$/;

/** A problem with the person's own key or account, safe to show them as is. */
export class OpenAIKeyError extends Error {}

type ResponsesReply = {
  model?: string;
  status?: string;
  incomplete_details?: { reason?: string | null } | null;
  error?: { message?: string | null } | null;
  output?: { type: string; content?: { type: string; text?: string; refusal?: string }[] }[];
  usage?: { input_tokens?: number; output_tokens?: number };
};

export class OpenAIMapModel {
  readonly id = "openai";

  constructor(private readonly options: { apiKey: string; model?: string; url?: string; fetch?: typeof fetch }) {}

  async generate(request: GenerateRequest): Promise<GenerateResult> {
    const model = this.options.model || DEFAULT_OPENAI_MODEL;
    const body = {
      model,
      store: false,
      ...(request.system ? { instructions: request.system } : {}),
      input: request.messages.map((m) => ({ role: m.role, content: m.content })),
      ...(request.maxTokens ? { max_output_tokens: request.maxTokens } : {}),
      ...(request.effort ? { reasoning: { effort: request.effort } } : {}),
      ...(request.jsonSchema
        ? { text: { format: { type: "json_schema", name: "architecture_map", strict: true, schema: request.jsonSchema } } }
        : {}),
    };

    let response: Response;
    try {
      response = await (this.options.fetch ?? fetch)(this.options.url ?? OPENAI_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.options.apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: request.signal,
      });
    } catch (error) {
      if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        throw new OpenAIKeyError("OpenAI took too long to answer. Try again.");
      }
      throw new OpenAIKeyError("Could not reach OpenAI. Try again in a minute.");
    }

    if (!response.ok) throw new OpenAIKeyError(await describeFailure(response));

    const reply = (await response.json()) as ResponsesReply;
    const parts = (reply.output ?? []).filter((item) => item.type === "message").flatMap((item) => item.content ?? []);
    const text = parts
      .filter((part) => part.type === "output_text")
      .map((part) => part.text ?? "")
      .join("");
    const refused = parts.some((part) => part.type === "refusal");
    const reason = reply.incomplete_details?.reason;
    return {
      text,
      model: reply.model ?? model,
      usage: { inputTokens: reply.usage?.input_tokens ?? 0, outputTokens: reply.usage?.output_tokens ?? 0 },
      finishReason: refused ? "refused" : reply.status === "completed" ? "complete" : reason === "max_output_tokens" ? "max_tokens" : "other",
    };
  }
}

/**
 * Plain words for OpenAI's errors. OpenAI's own messages can repeat part of
 * the key, so they are never passed through.
 */
async function describeFailure(response: Response): Promise<string> {
  let code = "";
  try {
    const body = (await response.json()) as { error?: { code?: string | null; type?: string | null } };
    code = `${body.error?.code ?? ""} ${body.error?.type ?? ""}`;
  } catch {
    // The status alone is enough.
  }
  if (response.status === 401) return "OpenAI didn't accept that key. Check that you copied the whole secret key, and that it hasn't been deleted.";
  if (/insufficient_quota|billing/.test(code)) {
    return "Your OpenAI account has no credit left. Add credit under Billing on the OpenAI platform, then try again.";
  }
  if (response.status === 429) return "OpenAI says this key is sending too many requests. Wait a minute and try again.";
  if (response.status === 403 || /model_not_found/.test(code) || response.status === 404) {
    return "This key's OpenAI project can't use the model ArchGit needs. Check the project's model permissions on the OpenAI platform.";
  }
  if (response.status >= 500) return "OpenAI is having trouble right now. Try again in a few minutes.";
  return "OpenAI couldn't make this map. Try again.";
}
