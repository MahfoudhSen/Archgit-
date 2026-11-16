import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

import { safeNextPath } from "@/lib/auth/redirect";
import { currentUserId } from "@/server/auth";
import { GitHubClient } from "@/server/github/client";
import { saveConnection } from "@/server/github/connection";
import { exchangeCode, GITHUB_STATE_COOKIE as STATE_COOKIE } from "@/server/github/oauth";

function sameState(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** GitHub redirects here after the user approves (or denies) access. */
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  let stored: { state?: string; next?: string } = {};
  try {
    stored = JSON.parse(request.cookies.get(STATE_COOKIE)?.value ?? "{}");
  } catch {
    stored = {};
  }
  const next = safeNextPath(stored.next, "/projects/new");
  const back = (status: string) => {
    const response = NextResponse.redirect(new URL(`${next}${next.includes("?") ? "&" : "?"}github=${status}`, origin));
    response.cookies.delete({ name: STATE_COOKIE, path: "/api/github" });
    return response;
  };

  const userId = await currentUserId();
  if (!userId) return NextResponse.redirect(new URL("/login", origin));

  const code = searchParams.get("code");
  const state = searchParams.get("state");
  if (searchParams.get("error")) return back("denied");
  if (!code || !state || !stored.state || !sameState(state, stored.state)) return back("error");

  try {
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || origin).replace(/\/$/, "");
    const { accessToken, scopes, refreshToken, expiresInSeconds } = await exchangeCode({ code, redirectUri: `${siteUrl}/api/github/callback` });
    const viewer = await new GitHubClient(accessToken).viewer();
    await saveConnection({
      userId,
      githubUserId: viewer.id,
      login: viewer.login,
      avatarUrl: viewer.avatar_url,
      scopes,
      accessToken,
      refreshToken,
      expiresInSeconds,
    });
    return back("connected");
  } catch (error) {
    console.error("GitHub OAuth callback failed", error);
    return back("error");
  }
}
