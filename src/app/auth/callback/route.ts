import { NextResponse, type NextRequest } from "next/server";

import { GITHUB_LOGIN_SCOPES } from "@/lib/auth/github-scopes";
import { safeNextPath } from "@/lib/auth/redirect";
import { createClient } from "@/lib/supabase/server";
import { GitHubClient } from "@/server/github/client";
import { logEvent } from "@/server/events";
import { saveConnection } from "@/server/github/connection";

/** Finishes GitHub sign-in, and keeps the token so the user's repositories work straight away. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  // The person pressed Cancel on GitHub's approval page.
  if (searchParams.get("error") === "access_denied") return NextResponse.redirect(`${origin}/login?error=denied`);

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) console.error("GitHub sign-in didn't finish", { host: request.headers.get("host"), reason: error.message });
    if (!error && data.session) {
      // A brand-new account was created moments ago.
      const isNew = Date.now() - new Date(data.session.user.created_at).getTime() < 5 * 60 * 1000;
      logEvent({ name: isNew ? "sign_in_new" : "sign_in", signedIn: true });
      const token = data.session.provider_token;
      if (token) {
        try {
          const viewer = await new GitHubClient(token).viewer();
          await saveConnection({
            userId: data.session.user.id,
            githubUserId: viewer.id,
            login: viewer.login,
            avatarUrl: viewer.avatar_url,
            scopes: GITHUB_LOGIN_SCOPES,
            accessToken: token,
            refreshToken: data.session.provider_refresh_token ?? null,
          });
        } catch (saveError) {
          // They're still signed in, and can reconnect from Settings.
          console.error("Saving the GitHub connection failed", saveError);
          return NextResponse.redirect(`${origin}/settings?github=error`);
        }
      }
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=link_invalid`);
}
