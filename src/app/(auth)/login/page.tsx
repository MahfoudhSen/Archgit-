import type { Metadata } from "next";
import Link from "next/link";

import { AuthCard } from "@/components/auth/auth-card";
import { LoginForm } from "@/components/auth/auth-forms";
import { OAuthButtons, OrDivider } from "@/components/auth/oauth-buttons";
import { safeNextPath } from "@/lib/auth/redirect";

export const metadata: Metadata = { title: "Sign in" };

const NOTICES: Record<string, string> = {
  link_invalid: "That link is invalid or has expired. Try again.",
  oauth_failed: "Could not start sign-in with that provider. Try again.",
  unsupported_provider: "That sign-in method is not available.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? safeNextPath(params.next) : undefined;
  const notice = typeof params.error === "string" ? NOTICES[params.error] : undefined;

  return (
    <AuthCard
      title="Welcome back"
      description="Sign in to continue building."
      footer={
        <>
          New to Vilopran?&nbsp;
          <Link href="/signup" className="text-foreground underline-offset-4 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <OAuthButtons next={next} />
      <OrDivider />
      <LoginForm next={next} notice={notice} />
    </AuthCard>
  );
}
