import { NextResponse, type NextRequest } from "next/server";

import { GITHUB_LOGIN_SCOPES } from "@/lib/auth/github-scopes";
import { safeNextPath } from "@/lib/auth/redirect";
import { createClient } from "@/lib/supabase/server";

/**
 * Signs in with GitHub again to get fresh access, then returns to the page the
 * person was on. Used by the "Reconnect GitHub" button when saved access expired.
 */
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const next = safeNextPath(searchParams.get("next"), "/projects/new");
  const site = (process.env.NEXT_PUBLIC_SITE_URL || origin).replace(/\/$/, "");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "github",
    options: {
      redirectTo: `${site}/auth/callback?next=${encodeURIComponent(next)}`,
      scopes: GITHUB_LOGIN_SCOPES.join(" "),
    },
  });
  if (error || !data.url) return NextResponse.redirect(new URL("/login?error=oauth_failed", origin));
  return NextResponse.redirect(data.url);
}
