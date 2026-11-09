import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * A signed note the server hands the browser with a prompt, and checks when
 * the browser brings back the AI's answer. It proves which repository, commit
 * and file list the answer must match, so the answer can be checked without
 * the server ever handling the visitor's AI key.
 */

export type DetailTicket = {
  kind: "guest" | "project";
  repo: string;
  branch: string | null;
  projectId: string | null;
  snapshotId: string | null;
  commitSha: string;
  readmePath: string | null;
  paths: string[];
  /** The code-analysis summary, used if the AI writes none. */
  summary: string;
  expires: number;
};

const LIFETIME_MS = 15 * 60 * 1000;

function secret(): string {
  const value = process.env.GITHUB_TOKEN_ENCRYPTION_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!value) throw new Error("No signing secret is configured.");
  return `archgit-detail-ticket:${value}`;
}

const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("base64url");

export function signTicket(ticket: Omit<DetailTicket, "expires">, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ ...ticket, expires: now + LIFETIME_MS })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

/** The ticket, or null if it was changed, signed by someone else, or has expired. */
export function verifyTicket(token: unknown, now = Date.now()): DetailTicket | null {
  if (typeof token !== "string" || token.length > 200_000) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const ticket = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as DetailTicket;
    if (typeof ticket.expires !== "number" || ticket.expires < now || !Array.isArray(ticket.paths)) return null;
    return ticket;
  } catch {
    return null;
  }
}
