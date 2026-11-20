import type { Metadata } from "next";
import Link from "next/link";

import { signInWithGitHub } from "@/app/(auth)/actions";
import { AuthCard } from "@/components/auth/auth-card";
import { GitHubIcon } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { safeNextPath } from "@/lib/auth/redirect";

export const metadata: Metadata = { title: "Sign in" };

const NOTICES: Record<string, string> = {
  link_invalid: "That sign-in didn't finish. Try again.",
  oauth_failed: "Couldn't start signing in with GitHub. Try again.",
  denied: "GitHub sign-in was cancelled. Press Sign in with GitHub to try again.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? safeNextPath(params.next) : undefined;
  const notice = typeof params.error === "string" ? NOTICES[params.error] : undefined;

  return (
    <AuthCard
      title="Sign in to ArchGit"
      description="Use your GitHub account. There's no separate account to create."
      footer={
        <span className="text-center">
          No GitHub account, or just looking?{" "}
          <Link href="/explore" className="text-foreground underline underline-offset-4">
            Continue as a guest
          </Link>
        </span>
      }
    >
      {notice ? (
        <p role="alert" className="text-destructive text-center text-sm">
          {notice}
        </p>
      ) : null}
      <form action={signInWithGitHub}>
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <Button type="submit" className="w-full">
          <GitHubIcon />
          Continue with GitHub
        </Button>
      </form>
      <p className="text-muted-foreground text-center text-xs text-pretty">
        GitHub will ask for access to your repositories, so ArchGit can map private ones and push notes when you ask it to.
      </p>
    </AuthCard>
  );
}
