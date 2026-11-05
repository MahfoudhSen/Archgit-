import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck, FolderKanban, Plus } from "lucide-react";

import { addExternalCodebase } from "@/app/(app)/projects/actions";

import { EmptyState } from "@/components/app/empty-state";
import { PageContainer, PageHeader } from "@/components/app/page-header";
import { ProjectCard, type ProjectSummary } from "@/components/dashboard/project-card";
import { AddCodebaseForm } from "@/components/project/add-codebase-form";
import { ConnectGitHubButton } from "@/components/project/github-connect";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { getConnectionInfo } from "@/server/github/connection";
import { isGitHubConfigured } from "@/server/github/oauth";
import { limitsFor } from "@/server/plans";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage({ searchParams }: PageProps<"/projects">) {
  const [viewer, query] = await Promise.all([requireViewer(), searchParams]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("projects")
    .select("id, name, description, language, framework, github_repo_url, last_analyzed_at, updated_at, is_external")
    .order("updated_at", { ascending: false });
  if (error) throw error;

  const all: (ProjectSummary & { is_external: boolean })[] = data;
  const projects = all.filter((project) => !project.is_external);
  const others = all.filter((project) => project.is_external);
  const connection = await getConnectionInfo(supabase, viewer.id);
  const { maxProjects, label } = limitsFor(viewer.profile.plan);

  return (
    <PageContainer>
      <PageHeader
        title="Projects"
        description={
          maxProjects === null
            ? `${all.length} projects`
            : `${all.length} of ${maxProjects} projects on the ${label} plan`
        }
        actions={
          <Button asChild>
            <Link href="/projects/new">
              <Plus />
              New project
            </Link>
          </Button>
        }
      />
      {query.deleted === "1" ? (
        <Alert>
          <CircleCheck className="text-success" />
          <AlertDescription className="text-foreground">Project deleted.</AlertDescription>
        </Alert>
      ) : null}
      <h2 className="text-muted-foreground text-xs font-medium tracking-wider uppercase">Your projects</h2>
      {projects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban />}
          title="No projects yet"
          description="Create a project to start mapping how your application works."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      )}

      <section className="space-y-3" aria-labelledby="other-codebases">
        <div>
          <h2 id="other-codebases" className="text-lg font-semibold">
            Other codebases
          </h2>
          <p className="text-muted-foreground text-sm">
            Paste a link to any GitHub repository your account can see, and ArchGit maps it the same way.
          </p>
        </div>
        {connection ? (
          <AddCodebaseForm action={addExternalCodebase} />
        ) : (
          <ConnectGitHubButton next="/projects" configured={isGitHubConfigured()} variant="outline" />
        )}
        {others.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {others.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>
        ) : null}
      </section>
    </PageContainer>
  );
}
