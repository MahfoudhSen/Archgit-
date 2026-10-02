import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

import { safeNextPath } from "@/lib/auth/redirect";
import { currentUserId } from "@/server/auth";
import { authorizeUrl, GITHUB_STATE_COOKIE as STATE_COOKIE, isGitHubConfigured } from "@/server/github/oauth";



/** Starts the GitHub OAuth flow for the signed-in user. */
export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const next = safeNextPath(searchParams.get("next"), "/projects/new");

  if (!(await currentUserId())) {
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(next)}`, origin));
  }
  if (!isGitHubConfigured()) {
    return NextResponse.redirect(new URL(`${next}${next.includes("?") ? "&" : "?"}github=not_configured`, origin));
  }

  const state = randomBytes(24).toString("base64url");
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || origin).replace(/\/$/, "");
  const response = NextResponse.redirect(authorizeUrl({ state, redirectUri: `${siteUrl}/api/github/callback` }));
  response.cookies.set(STATE_COOKIE, JSON.stringify({ state, next }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/github",
    maxAge: 600,
  });
  return response;
}
