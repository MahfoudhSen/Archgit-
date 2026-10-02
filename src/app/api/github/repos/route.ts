import { NextResponse } from "next/server";

import { currentUserId } from "@/server/auth";
import { githubClientFor } from "@/server/github/connection";
import { githubErrorResponse } from "../respond";

export type RepoOption = {
  fullName: string;
  description: string | null;
  private: boolean;
  defaultBranch: string;
  language: string | null;
  sizeKb: number;
  pushedAt: string | null;
  archived: boolean;
};

/** Repositories the signed-in user can access, for the repository picker. */
export async function GET() {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  try {
    const github = await githubClientFor(userId);
    const repos = await github.listRepos();
    const options: RepoOption[] = repos.map((repo) => ({
      fullName: repo.full_name,
      description: repo.description,
      private: repo.private,
      defaultBranch: repo.default_branch,
      language: repo.language,
      sizeKb: repo.size,
      pushedAt: repo.pushed_at,
      archived: repo.archived,
    }));
    return NextResponse.json({ repos: options }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return githubErrorResponse(error);
  }
}
