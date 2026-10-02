import type { Metadata } from "next";

import { connectRepository } from "@/app/(app)/projects/actions";
import { ConnectGitHubButton } from "@/components/project/github-connect";
import { RepoPicker } from "@/components/project/repo-picker";
import { DeleteProjectForm, IgnoreRulesForm, ProjectDetailsForm } from "@/components/project/settings-forms";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";
import { getConnectionInfo } from "@/server/github/connection";
import { isGitHubConfigured } from "@/server/github/oauth";
import { getProjectOr404 } from "@/server/projects";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Project settings" };

export default async function ProjectSettingsPage({ params }: PageProps<"/projects/[id]/settings">) {
  const { id } = await params;
  const viewer = await requireViewer();
  const project = await getProjectOr404(id);
  const connection = await getConnectionInfo(await createClient(), viewer.id);

  return (
    <div className="grid max-w-3xl gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent>
          <ProjectDetailsForm projectId={project.id} name={project.name} description={project.description} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Repository</CardTitle>
          <CardDescription>
            {project.github_repo_full_name
              ? `Connected to ${project.github_repo_full_name} (${project.default_branch}). Pick another repository or branch to switch.`
              : "No repository connected yet."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {connection ? (
            <RepoPicker
              action={connectRepository}
              projectId={project.id}
              submitLabel={project.github_repo_full_name ? "Switch and analyze" : "Connect and analyze"}
            />
          ) : (
            <ConnectGitHubButton next={`/projects/${project.id}/settings`} configured={isGitHubConfigured()} />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Ignore rules</CardTitle>
          <CardDescription>Skip parts of the repository you don&apos;t want analyzed.</CardDescription>
        </CardHeader>
        <CardContent>
          <IgnoreRulesForm projectId={project.id} patterns={project.ignore_patterns} />
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle>Delete project</CardTitle>
          <CardDescription>
            Deletes the project and its conversations, history and analysis from Vilopran. Your GitHub repository is
            not touched.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DeleteProjectForm projectId={project.id} name={project.name} />
        </CardContent>
      </Card>
    </div>
  );
}
