import type { Metadata } from "next";

import { GitHubIcon } from "@/components/brand";
import { PageContainer, PageHeader } from "@/components/app/page-header";
import { NewProjectForm } from "@/components/dashboard/new-project-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "New project" };

export default function NewProjectPage() {
  return (
    <PageContainer>
      <PageHeader title="What are you building?" description="Bring an existing repository, or start fresh." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="opacity-80">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <GitHubIcon className="size-4" />
              Connect a GitHub repository
              <Badge variant="secondary">Coming soon</Badge>
            </CardTitle>
            <CardDescription>
              Pick a repository and branch, and Vilopran maps its architecture so you can click through how it works.
            </CardDescription>
          </CardHeader>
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
