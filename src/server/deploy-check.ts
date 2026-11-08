/**
 * Settings the app can't work without, checked once at startup so a deploy with
 * a missing value says exactly what to add instead of failing on some page later.
 */
const REQUIRED = [
  "NEXT_PUBLIC_SITE_URL",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "GITHUB_TOKEN_ENCRYPTION_KEY",
] as const;

export function deploymentProblems(env: Record<string, string | undefined>): string[] {
  const problems = REQUIRED.filter((name) => !env[name]?.trim()).map((name) => `${name} is not set.`);
  const site = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (site) {
    if (/localhost|127\.0\.0\.1/.test(site)) problems.push("NEXT_PUBLIC_SITE_URL still points to localhost.");
    else if (!site.startsWith("https://")) problems.push("NEXT_PUBLIC_SITE_URL should start with https://.");
    if (site.endsWith("/")) problems.push("NEXT_PUBLIC_SITE_URL should not end with a slash.");
  }
  const key = env.GITHUB_TOKEN_ENCRYPTION_KEY?.trim();
  if (key && Buffer.from(key, "base64").length !== 32) {
    problems.push("GITHUB_TOKEN_ENCRYPTION_KEY must be 32 random bytes in base64 (openssl rand -base64 32).");
  }
  return problems;
}
