import "server-only";

import { serverEnv } from "@/server/env";
import { CLAUDE_KEY_PATTERN, CLAUDE_MAP_MODELS, type ClaudeChoice, ClaudeMapModel } from "./claude";
import { OPENAI_KEY_PATTERN, OpenAIMapModel } from "./openai";
import type { MapModel } from "@/server/architecture/ai-map";

export const BAD_KEY_MESSAGE = "That doesn't look like a Claude key (sk-ant-...) or an OpenAI key (sk-...).";

/** The model for a person's own key, chosen by the key's shape. Null when it's neither. */
export function modelForOwnKey(rawKey: string, choice: ClaudeChoice = "fast"): MapModel | null {
  const key = rawKey.trim();
  if (CLAUDE_KEY_PATTERN.test(key)) return new ClaudeMapModel({ apiKey: key, model: CLAUDE_MAP_MODELS[choice] ?? CLAUDE_MAP_MODELS.fast });
  if (OPENAI_KEY_PATTERN.test(key)) return new OpenAIMapModel({ apiKey: key, model: serverEnv().OPENAI_MODEL });
  return null;
}
