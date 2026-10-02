import type { Metadata } from "next";

import { createProjectFromRepository } from "@/app/(app)/projects/actions";
import { PageContainer, PageHeader } from "@/components/app/page-header";
import { GitHubIcon } from "@/components/brand";
import { NewProjectForm } from "@/components/dashboard/new-project-form";
import { ConnectGitHubButton, GitHubNotice } from "@/components/project/github-connect";
import { RepoPicker } from "@/components/project/repo-picker";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { getConnectionInfo } from "@/server/github/connection";
import { isGitHubConfigured } from "@/server/github/oauth";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "New project" };

export default async function NewProjectPage({ searchParams }: PageProps<"/projects/new">) {
  const [viewer, query] = await Promise.all([requireViewer(), searchParams]);
  const connection = await getConnectionInfo(await createClient(), viewer.id);

  return (
    <PageContainer>
      <PageHeader title="What are you building?" description="Bring an existing repository, or start fresh." />
      <GitHubNotice status={query.github} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <GitHubIcon />
              Connect a GitHub repository
            </CardTitle>
            <CardDescription>
              {connection
                ? `Connected as @${connection.login}. Pick a repository and branch, and Vilopran maps how it works.`
                : "Pick a repository and branch, and Vilopran maps its architecture so you can click through how it works."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {connection ? (
              <RepoPicker action={createProjectFromRepository} submitLabel="Create and analyze" />
            ) : (
              <ConnectGitHubButton next="/projects/new" configured={isGitHubConfigured()} />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Start a new project</CardTitle>
            <CardDescription>Name it now. You can connect a repository to it later.</CardDescription>
          </CardHeader>
          <CardContent>
            <NewProjectForm />
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
