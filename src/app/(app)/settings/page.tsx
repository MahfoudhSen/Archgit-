import type { Metadata } from "next";
import Link from "next/link";
import { LogOut } from "lucide-react";

import { signOut } from "@/app/(auth)/actions";
import { PageContainer, PageHeader } from "@/components/app/page-header";
import { ProfileForm } from "@/components/app/profile-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DisconnectGitHubButton } from "@/components/app/disconnect-github";
import { GitHubIcon } from "@/components/brand";
import { ConnectGitHubButton } from "@/components/project/github-connect";
import { createClient } from "@/lib/supabase/server";
import { getConnectionInfo } from "@/server/github/connection";
import { isGitHubConfigured } from "@/server/github/oauth";
import { limitsFor } from "@/server/plans";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const viewer = await requireViewer();
  const plan = limitsFor(viewer.profile.plan);
  const github = await getConnectionInfo(await createClient(), viewer.id);

  return (
    <PageContainer>
      <PageHeader title="Settings" />
      <div className="grid max-w-3xl gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
            <CardDescription>{viewer.email}</CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm displayName={viewer.profile.display_name ?? ""} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <GitHubIcon />
              GitHub
            </CardTitle>
            <CardDescription>
              {github
                ? `Connected as @${github.login}. Disconnecting also revokes Vilopran's access on GitHub.`
                : "Not connected. Connect GitHub to analyze your repositories."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {github ? (
              <DisconnectGitHubButton />
            ) : (
              <ConnectGitHubButton next="/settings" configured={isGitHubConfigured()} variant="outline" />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              Plan <Badge variant="secondary">{plan.label}</Badge>
            </CardTitle>
            <CardDescription>
              {plan.maxProjects === null ? "Unlimited projects" : `Up to ${plan.maxProjects} projects`} and{" "}
              {plan.aiRequestsPerMonth === null ? "unlimited" : plan.aiRequestsPerMonth} AI actions per month.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Security</CardTitle>
            <CardDescription>Change your password or sign out of this device.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href="/forgot-password">Reset password</Link>
            </Button>
            <form action={signOut}>
              <Button variant="outline" type="submit">
                <LogOut />
                Sign out
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
