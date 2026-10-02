import { NextResponse, type NextRequest } from "next/server";

import { currentUserId } from "@/server/auth";
import { githubClientFor } from "@/server/github/connection";
import { githubErrorResponse } from "../respond";

/** Branches of one repository, for the branch picker. */
export async function GET(request: NextRequest) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const repo = request.nextUrl.searchParams.get("repo") ?? "";
  try {
    const github = await githubClientFor(userId);
    const branches = await github.listBranches(repo);
    return NextResponse.json(
      { branches: branches.map((branch) => branch.name) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return githubErrorResponse(error);
  }
}
