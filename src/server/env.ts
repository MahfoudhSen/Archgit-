import "server-only";

import { z } from "zod";

/** Server-only secrets (spec 35, 40). Importing this from client code fails the build. */
const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  DATABASE_URL: z.string().optional(),
  GITHUB_CLIENT_ID: z.string().optional(),
  GITHUB_CLIENT_SECRET: z.string().optional(),
  // 32 random bytes, base64. Encrypts stored GitHub tokens at rest.
  GITHUB_TOKEN_ENCRYPTION_KEY: z.string().optional(),
  AI_PROVIDER: z.enum(["anthropic"]).default("anthropic"),
  AI_PROVIDER_KEY: z.string().min(1).optional(),
  AI_MODEL: z.string().optional(),
  /**
   * Optional: the site owner's OpenAI key. When set, every new map is detailed
   * automatically and billed to this key; visitors don't need their own.
   */
  OPENAI_API_KEY: z.string().min(1).optional(),
  /** Comma-separated emails that may open the /admin usage page. */
  ADMIN_EMAILS: z.string().optional(),
  /** OpenAI model for detailed maps (default gpt-6-luna). */
  OPENAI_MODEL: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  if (cached) return cached;
  // Treat empty strings from .env files as unset.
  const raw = Object.fromEntries(
    Object.keys(serverEnvSchema.shape).map((key) => [key, process.env[key] || undefined]),
  );
  cached = serverEnvSchema.parse(raw);
  return cached;
}

export function requireServerEnv<K extends keyof ServerEnv>(key: K): NonNullable<ServerEnv[K]> {
  const value = serverEnv()[key];
  if (value === undefined || value === null || value === "") {
    throw new Error(`${key} is not set. Add it to .env.local (see .env.example).`);
  }
  return value as NonNullable<ServerEnv[K]>;
}
