import "server-only";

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

/** A node in architecture_state, as produced by repository analysis. */
export type ArchitectureNode = {
  id: string;
  name: string;
  type: string;
  description?: string;
  files?: string[];
  layer?: string;
};

export type ArchitectureEdge = {
  source: string;
  target: string;
  relationship: string;
};

export type ArchitectureState = {
  nodes: ArchitectureNode[];
  edges: ArchitectureEdge[];
  layers: { id: string; name: string }[];
};

export type RepositorySnapshot = {
  /** Already filtered: no secrets, no ignored paths (spec 19). */
  files: { path: string; content: string }[];
  language?: string;
  framework?: string;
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
  analyzeRepository(snapshot: RepositorySnapshot): Promise<ArchitectureState>;
  explainComponent(input: {
    node: ArchitectureNode;
    architecture: ArchitectureState;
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
