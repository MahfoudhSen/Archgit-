import "server-only";

import type { Architecture, ArchitectureNode } from "@/lib/architecture/types";

/**
 * Provider-neutral AI interface (spec 34). Application code depends on this,
 * never on a vendor SDK, so providers can be swapped or mixed later. All
 * implementations run server-side only (spec 35).
 */

export type ChatRole = "user" | "assistant";

export type ChatMessage = {
  role: ChatRole;
  content: string;
};

export type GenerateRequest = {
  /** Stable instructions and project context. */
  system?: string;
  messages: ChatMessage[];
  maxTokens?: number;
  /** How much reasoning to spend. Providers map this to their own controls. */
  effort?: "low" | "medium" | "high";
  /** Constrain the reply to JSON matching this JSON Schema. */
  jsonSchema?: Record<string, unknown>;
  signal?: AbortSignal;
};

export type TokenUsage = {
  inputTokens: number;
  outputTokens: number;
};

export type GenerateResult = {
  text: string;
  model: string;
  usage: TokenUsage;
  /** "refused" when the provider declined the request on policy grounds. */
  finishReason: "complete" | "max_tokens" | "refused" | "other";
};

export type StreamChunk =
  | { type: "text"; text: string }
  | { type: "done"; result: GenerateResult };

/** What repository analysis sends the model: the static map plus short excerpts, never the whole repo (spec 18). */
export type ArchitectureBrief = {
  stack: string | null;
  languages: string[];
  nodes: { id: string; name: string; type: string; layer: string; files: string[] }[];
  edges: { source: string; target: string; relationship: string }[];
  /** Already redacted; secret files never get here (spec 19). */
  excerpts: { path: string; content: string }[];
};

/** The model's plain-language layer over the static map. */
export type ArchitectureNarration = {
  summary: string;
  nodes: { id: string; name: string; description: string; concepts: string[] }[];
  model: string;
  usage: TokenUsage;
};

export type ProposedFileChange = {
  path: string;
  changeType: "created" | "modified" | "deleted" | "renamed";
  diff: string;
  summary: string;
};

export interface AIProvider {
  readonly id: string;
  generate(request: GenerateRequest): Promise<GenerateResult>;
  stream(request: GenerateRequest): AsyncIterable<StreamChunk>;
  summarize(text: string, options?: { maxWords?: number; signal?: AbortSignal }): Promise<GenerateResult>;
  analyzeRepository(brief: ArchitectureBrief, options?: { signal?: AbortSignal }): Promise<ArchitectureNarration>;
  explainComponent(input: {
    node: ArchitectureNode;
    architecture: Architecture;
    projectSummary?: string;
    question?: string;
  }): Promise<GenerateResult>;
  generateChanges(input: {
    instruction: string;
    files: { path: string; content: string }[];
    projectSummary?: string;
  }): Promise<ProposedFileChange[]>;
}

export class AIProviderError extends Error {
  constructor(
    message: string,
    readonly kind: "auth" | "rate_limited" | "bad_request" | "unavailable" | "unknown",
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "AIProviderError";
  }
}

export class NotYetImplementedError extends Error {
  constructor(feature: string) {
    super(`${feature} is not implemented yet.`);
    this.name = "NotYetImplementedError";
  }
}
