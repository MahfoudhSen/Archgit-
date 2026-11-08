import { NextResponse } from "next/server";

import { GitHubError } from "@/server/github/client";

export function githubErrorResponse(error: unknown) {
  if (error instanceof GitHubError) {
    const status = error.kind === "unauthorized" ? 401 : error.kind === "not_found" ? 404 : error.kind === "rate_limited" ? 429 : error.kind === "conflict" ? 409 : error.kind === "forbidden" ? 403 : error.kind === "rejected" ? 422 : 502;
    return NextResponse.json({ error: error.message, kind: error.kind }, { status });
  }
  console.error("GitHub request failed", error);
  return NextResponse.json({ error: "Couldn't load from GitHub. Try again." }, { status: 500 });
}
