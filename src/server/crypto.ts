import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import { requireServerEnv } from "@/server/env";

const ALGORITHM = "aes-256-gcm";
const VERSION = "v1";

function key(): Buffer {
  const raw = Buffer.from(requireServerEnv("GITHUB_TOKEN_ENCRYPTION_KEY"), "base64");
  if (raw.length !== 32) throw new Error("GITHUB_TOKEN_ENCRYPTION_KEY must be 32 bytes, base64-encoded.");
  return raw;
}

/** AES-256-GCM. Output: v1.<iv>.<tag>.<ciphertext>, each base64url. */
export function encryptSecret(plaintext: string, secretKey: Buffer = key()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, secretKey, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv, tag, ciphertext].map((part) => (typeof part === "string" ? part : part.toString("base64url"))).join(".");
}

export function decryptSecret(payload: string, secretKey: Buffer = key()): string {
  const [version, iv, tag, ciphertext] = payload.split(".");
  if (version !== VERSION || !iv || !tag || !ciphertext) throw new Error("Unrecognised encrypted secret format.");
  const decipher = createDecipheriv(ALGORITHM, secretKey, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}
