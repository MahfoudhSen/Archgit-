import "server-only";

import { requireServerEnv, serverEnv } from "@/server/env";
import { AnthropicProvider } from "./anthropic";
import { CLAUDE_MAP_MODELS, ClaudeMapModel } from "./claude";
import { OpenAIMapModel } from "./openai";
import type { AIProvider } from "./provider";

export type { AIProvider } from "./provider";

let provider: AIProvider | undefined;

/** Returns the configured AI provider. Add new vendors here behind AI_PROVIDER. */
export function getAIProvider(): AIProvider {
  if (provider) return provider;
  const env = serverEnv();
  switch (env.AI_PROVIDER) {
    case "anthropic":
      provider = new AnthropicProvider({ apiKey: requireServerEnv("AI_PROVIDER_KEY"), model: env.AI_MODEL });
      return provider;
  }
}

/** True when a provider key is set; features that need AI degrade gracefully without it. */
export function isAIConfigured(): boolean {
  return Boolean(serverEnv().AI_PROVIDER_KEY);
}

/**
 * The model the site pays for to make detailed maps: the owner's Claude key
 * (AI_PROVIDER_KEY) if set, else their OpenAI key, else none (maps come from code
 * analysis, and visitors can still bring their own key).
 */
export function siteMapModel(): Pick<AIProvider, "generate"> | null {
  const env = serverEnv();
  if (env.AI_PROVIDER_KEY) return new ClaudeMapModel({ apiKey: env.AI_PROVIDER_KEY, model: env.AI_MODEL || CLAUDE_MAP_MODELS.accurate });
  if (env.OPENAI_API_KEY) return new OpenAIMapModel({ apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL });
  return null;
}
