import "server-only";

import { requireServerEnv, serverEnv } from "@/server/env";
import { AnthropicProvider } from "./anthropic";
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
