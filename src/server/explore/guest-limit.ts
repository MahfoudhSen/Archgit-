import "server-only";

import { createHash } from "node:crypto";

import { createAdminClient } from "@/lib/supabase/admin";
import { createRateLimiter } from "./rate-limit";

export const GUEST_LIMITS = { perVisitorPerHour: 10, everyonePerHour: 200 };
const HOUR = 60 * 60 * 1000;

// Used only if the database can't be reached, so guests aren't locked out by an outage.
const fallbackVisitor = createRateLimiter(GUEST_LIMITS.perVisitorPerHour, HOUR);
const fallbackEveryone = createRateLimiter(GUEST_LIMITS.everyonePerHour, HOUR);

/** A salted hash, so the table never holds an IP address. */
export function visitorKey(ip: string): string {
  const salt = process.env.GITHUB_TOKEN_ENCRYPTION_KEY || "archgit";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

/** Records and allows a new guest analysis, unless this visitor or everyone together is over the hourly limit. */
export async function allowGuestAnalysis(ip: string): Promise<boolean> {
  const visitor = visitorKey(ip);
  try {
    const admin = createAdminClient();
    const since = new Date(Date.now() - HOUR).toISOString();
    const [mine, everyone] = await Promise.all([
      admin.from("guest_map_requests").select("id", { count: "exact", head: true }).eq("visitor", visitor).gte("created_at", since),
      admin.from("guest_map_requests").select("id", { count: "exact", head: true }).gte("created_at", since),
    ]);
    if (mine.error || everyone.error) throw mine.error ?? everyone.error;
    if ((mine.count ?? 0) >= GUEST_LIMITS.perVisitorPerHour || (everyone.count ?? 0) >= GUEST_LIMITS.everyonePerHour) return false;
    const { error } = await admin.from("guest_map_requests").insert({ visitor });
    if (error) throw error;
    // Keep the table small: a day of history is plenty for an hourly limit.
    void admin.from("guest_map_requests").delete().lt("created_at", new Date(Date.now() - 24 * HOUR).toISOString()).then(() => {});
    return true;
  } catch (error) {
    console.error("Guest limit check fell back to this server's memory", error);
    return fallbackVisitor(visitor) && fallbackEveryone("all");
  }
}

/** The visitor's address as the host reports it. Vercel sets x-real-ip and overwrites x-forwarded-for. */
export function clientIp(headers: Headers): string {
  return headers.get("x-real-ip")?.trim() || headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
