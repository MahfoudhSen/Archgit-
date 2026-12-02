/**
 * Only allow redirects to same-origin paths, so `?next=` cannot be used as an
 * open redirect.
 *
 * Browsers drop tabs and new lines from URLs and read "\" as "/", so
 * "/\t/evil.com" would become "//evil.com", another site. The path is parsed
 * the way a browser would and must stay on this site.
 */
export function safeNextPath(next: unknown, fallback = "/dashboard"): string {
  if (typeof next !== "string" || !next.startsWith("/")) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(next)) return fallback;
  const base = "https://archgit.invalid";
  let url: URL;
  try {
    url = new URL(next, base);
  } catch {
    return fallback;
  }
  if (url.origin !== base) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}
