/**
 * Where GitHub should send someone back after signing in: the same address
 * they started on. The browser keeps a sign-in check on that exact address,
 * so starting on one (www.archgit.com) and finishing on another (archgit.com)
 * fails with "That sign-in didn't finish".
 */
export function callbackOrigin(input: { configured?: string | null; host?: string | null; proto?: string | null; fallback: string }): string {
  const configured = input.configured?.trim().replace(/\/$/, "");
  const host = input.host?.split(",")[0]?.trim().toLowerCase();
  if (host && /^[a-z0-9.-]+(:\d+)?$/.test(host)) {
    const proto = input.proto?.split(",")[0]?.trim() === "http" ? "http" : "https";
    const origin = `${proto}://${host}`;
    // Prefer the configured address when it's the same site, so it matches Supabase's settings exactly.
    if (configured && new URL(configured).host === host) return configured;
    return origin;
  }
  return configured || input.fallback;
}

/** "www.archgit.com" → "archgit.com"; null when the host has no www. */
export function withoutWww(host: string | null): string | null {
  return host && /^www\./i.test(host) ? host.slice(4) : null;
}
