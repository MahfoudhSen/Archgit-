import "server-only";

import Anthropic from "@anthropic-ai/sdk";

import type { Architecture, ArchitectureNode } from "@/lib/architecture/types";
import { NARRATION_JSON_SCHEMA, NARRATION_SYSTEM, narrationPrompt, parseNarration } from "./narration";
import {
  type AIProvider,
  AIProviderError,
  type ArchitectureBrief,
  type ArchitectureNarration,
  type GenerateRequest,
  type GenerateResult,
  NotYetImplementedError,
  type ProposedFileChange,
  type StreamChunk,
} from "./provider";

export const DEFAULT_ANTHROPIC_MODEL = "claude-opus-5-5";

// Server-side fallback: if the primary model declines on policy grounds, the
// API retries the same request on a suitable model within the same call.
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

type Params = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;

function toFinishReason(stopReason: string | null): GenerateResult["finishReason"] {
  switch (stopReason) {
    case "end_turn":
    case "stop_sequence":
      return "complete";
    case "max_tokens":
      return "max_tokens";
    case "refusal":
      return "refused";
    default:
      return "other";
  }
}

function toResult(message: Anthropic.Beta.Messages.BetaMessage): GenerateResult {
  const text = message.content
    .filter((block): block is Anthropic.Beta.Messages.BetaTextBlock => block.type === "text")
    .map((block) => block.text)
    .join("");
  return {
    text,
    model: message.model,
    usage: { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens },
    finishReason: toFinishReason(message.stop_reason),
  };
}

function toProviderError(error: unknown): AIProviderError {
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return new AIProviderError("AI provider rejected the server's credentials.", "auth", { cause: error });
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new AIProviderError("AI provider is rate limiting requests.", "rate_limited", { cause: error });
  }
  if (error instanceof Anthropic.BadRequestError) {
    return new AIProviderError("AI provider rejected the request.", "bad_request", { cause: error });
  }
  if (error instanceof Anthropic.APIConnectionError || error instanceof Anthropic.InternalServerError) {
    return new AIProviderError("AI provider is unavailable.", "unavailable", { cause: error });
  }
  return new AIProviderError("AI request failed.", "unknown", { cause: error });
}

export class AnthropicProvider implements AIProvider {
  readonly id = "anthropic";
  private readonly client: Anthropic;
  private readonly model: string;

  constructor(options: { apiKey: string; model?: string }) {
    this.client = new Anthropic({ apiKey: options.apiKey });
    this.model = options.model || DEFAULT_ANTHROPIC_MODEL;
  }

  private params(request: GenerateRequest, defaultMaxTokens: number): Params {
    return {
      model: this.model,
      max_tokens: request.maxTokens ?? defaultMaxTokens,
      // Set explicitly: Opus 5.5 defaults to medium, and explanations for
      // students rarely need more.
      output_config: {
        effort: request.effort ?? "medium",
        ...(request.jsonSchema ? { format: { type: "json_schema", schema: request.jsonSchema } } : {}),
      },
      ...(request.system ? { system: request.system } : {}),
      messages: request.messages.map((message) => ({ role: message.role, content: message.content })),
      betas: [FALLBACK_BETA],
      fallbacks: "default",
    };
  }

  async generate(request: GenerateRequest): Promise<GenerateResult> {
    try {
      const message = await this.client.beta.messages.create(this.params(request, 16_000), {
        signal: request.signal,
      });
      return toResult(message);
    } catch (error) {
      throw toProviderError(error);
    }
  }

  async *stream(request: GenerateRequest): AsyncIterable<StreamChunk> {
    try {
      const stream = this.client.beta.messages.stream(this.params(request, 64_000), { signal: request.signal });
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          yield { type: "text", text: event.delta.text };
        }
      }
      yield { type: "done", result: toResult(await stream.finalMessage()) };
    } catch (error) {
      throw toProviderError(error);
    }
  }

  summarize(text: string, options?: { maxWords?: number; signal?: AbortSignal }): Promise<GenerateResult> {
    const maxWords = options?.maxWords ?? 500;
    return this.generate({
      system: `Summarize the conversation or document you are given in at most ${maxWords} words. Keep decisions, open questions and the current state of the work; drop pleasantries.`,
      messages: [{ role: "user", content: text }],
      effort: "low",
      signal: options?.signal,
    });
  }

  async analyzeRepository(brief: ArchitectureBrief, options?: { signal?: AbortSignal }): Promise<ArchitectureNarration> {
    const result = await this.generate({
      system: NARRATION_SYSTEM,
      messages: [{ role: "user", content: narrationPrompt(brief) }],
      effort: "low",
      maxTokens: 12_000,
      jsonSchema: NARRATION_JSON_SCHEMA as unknown as Record<string, unknown>,
      signal: options?.signal,
    });
    const narration = parseNarration(brief, result);
    if (!narration) throw new AIProviderError("The AI response could not be used.", "unknown");
    return narration;
  }

  // Component explanations and change generation build on generate()/stream()
  // in Sprints 4 and 6.
  async explainComponent(_input: {
    node: ArchitectureNode;
    architecture: Architecture;
    projectSummary?: string;
    question?: string;
  }): Promise<GenerateResult> {
    throw new NotYetImplementedError("Component explanations");
  }

  async generateChanges(_input: {
    instruction: string;
    files: { path: string; content: string }[];
    projectSummary?: string;
  }): Promise<ProposedFileChange[]> {
    throw new NotYetImplementedError("Change generation");
  }
}
