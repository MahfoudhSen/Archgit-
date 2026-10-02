import type { Metadata } from "next";
import Link from "next/link";
import { FolderKanban, Plus } from "lucide-react";

import { EmptyState } from "@/components/app/empty-state";
import { PageContainer, PageHeader } from "@/components/app/page-header";
import { ProjectCard, type ProjectSummary } from "@/components/dashboard/project-card";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/server";
import { limitsFor } from "@/server/plans";
import { requireViewer } from "@/server/session";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage() {
  const viewer = await requireViewer();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("projects")
    .select("id, name, description, language, framework, github_repo_url, updated_at, conversations(count)")
    .order("updated_at", { ascending: false });
  if (error) throw error;

  const projects: ProjectSummary[] = data.map(({ conversations, ...project }) => ({
    ...project,
    conversationCount: conversations?.[0]?.count ?? 0,
  }));
  const { maxProjects, label } = limitsFor(viewer.profile.plan);

  return (
    <PageContainer>
      <PageHeader
        title="Projects"
        description={
          maxProjects === null
            ? `${projects.length} projects`
            : `${projects.length} of ${maxProjects} projects on the ${label} plan`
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
    </PageContainer>
  );
}
