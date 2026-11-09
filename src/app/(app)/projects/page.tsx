import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck, FolderKanban, Plus } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { PageContainer, PageHeader } from "@/components/app/page-header";
import { ProjectCard, type ProjectSummary } from "@/components/dashboard/project-card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage({ searchParams }: PageProps<"/projects">) {
  const [, query] = await Promise.all([requireViewer(), searchParams]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("projects")
    .select("id, name, description, language, framework, github_repo_url, last_analyzed_at, updated_at, is_external")
    .order("updated_at", { ascending: false });
  if (error) throw error;

  const all: (ProjectSummary & { is_external: boolean })[] = data;
  const projects = all.filter((project) => !project.is_external);

  return (
    <PageContainer>
      <PageHeader
        title="Projects"
        description={`${projects.length} ${projects.length === 1 ? "project" : "projects"}`}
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

      <p className="text-muted-foreground text-sm">
        Mapping someone else&apos;s repository?{" "}
        <Link href="/codebases" className="text-foreground underline underline-offset-4">
          Go to Other codebases
        </Link>
      </p>
    </PageContainer>
  );
}
